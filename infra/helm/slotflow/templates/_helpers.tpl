{{- define "slotflow.fullname" -}}{{ .Release.Name }}{{- end -}}

{{- define "slotflow.labels" -}}
app.kubernetes.io/part-of: slotflow
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/version: {{ .Values.image.tag | quote }}
slotflow.kz/environment: {{ .Values.environment }}
{{- end -}}

{{- define "slotflow.image" -}}
{{- $root := index . 0 -}}{{- $name := index . 1 -}}
{{- if $root.Values.image.registry -}}{{ $root.Values.image.registry }}/{{- end -}}{{ $name }}:{{ $root.Values.image.tag }}
{{- end -}}

{{- define "slotflow.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}{{ default (include "slotflow.fullname" .) .Values.serviceAccount.name }}{{- else -}}{{ default "default" .Values.serviceAccount.name }}{{- end -}}
{{- end -}}

{{/* Environment shared by web, worker and the migration Job: ConfigMap + Secret. */}}
{{- define "slotflow.envFrom" -}}
- configMapRef:
    name: {{ include "slotflow.fullname" . }}-config
- secretRef:
    name: {{ .Values.existingSecret }}
{{- end -}}

{{/* DATABASE_URL (pooled) and MIGRATION_DATABASE_URL (direct), assembled from the CNPG secret at pod start. */}}
{{- define "slotflow.dbEnv" -}}
{{- if .Values.database.cnpgSecret }}
- name: DB_USER
  valueFrom: { secretKeyRef: { name: {{ .Values.database.cnpgSecret }}, key: username } }
- name: DB_PASSWORD
  valueFrom: { secretKeyRef: { name: {{ .Values.database.cnpgSecret }}, key: password } }
- name: DATABASE_URL
  value: "postgres://$(DB_USER):$(DB_PASSWORD)@{{ .Values.database.pooledHost }}:5432/{{ .Values.database.name }}"
- name: MIGRATION_DATABASE_URL
  value: "postgres://$(DB_USER):$(DB_PASSWORD)@{{ .Values.database.directHost }}:5432/{{ .Values.database.name }}"
{{- end }}
{{- end -}}

{{- define "slotflow.commonEnv" -}}
{{ include "slotflow.dbEnv" . }}
- name: OTEL_RESOURCE_ATTRIBUTES
  value: "deployment.environment={{ .Values.environment }},service.version={{ .Values.image.tag }}"
- name: K8S_POD_NAME
  valueFrom: { fieldRef: { fieldPath: metadata.name } }
{{- end -}}
