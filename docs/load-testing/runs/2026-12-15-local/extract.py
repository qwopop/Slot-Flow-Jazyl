# Reads one tier folder of this run (k6 end-of-test output, Postgres and host samples) and prints the REPORT.md numbers.
# Usage: python3 extract.py 1K 5K 10K 25K
import re,sys,json,os
import os
S=os.path.dirname(os.path.abspath(__file__))
def trend(txt,name):
    m=re.search(re.escape(name)+r'\.*: avg=(\S+)\s+min=(\S+)\s+med=(\S+)\s+p\(90\)=(\S+)\s+p\(95\)=(\S+)\s+p\(99\)=(\S+)\s+max=(\S+)',txt)
    return dict(zip(['avg','min','med','p90','p95','p99','max'],m.groups())) if m else None
for t in sys.argv[1:]:
    txt=open(f'{S}/{t}/k6-output.txt').read()
    r={'tier':t}
    r['all']=trend(txt,'http_req_duration')
    for p in ['customer','owner','visitor','webhook']:
        r[p]=trend(txt,'{ persona:%s }'%p)
    r['lcp']=trend(txt,'browser_web_vital_lcp'); r['fcp']=trend(txt,'browser_web_vital_fcp')
    m=re.search(r'http_req_failed\.*: (\S+)\s+(\d+) out of (\d+)',txt); r['failed']=m.groups() if m else None
    m=re.search(r'http_reqs\.*: (\d+)\s+(\S+)/s',txt); r['reqs']=m.groups() if m else None
    m=re.search(r'dropped_iterations\.*: (\d+)',txt); r['dropped']=m.group(1) if m else '0'
    m=re.search(r'vus_max\.*: (\d+)',txt); r['vus_max']=m.group(1) if m else None
    m=re.search(r'\bvus\.*: \d+\s+min=\d+\s+max=(\d+)',txt); r['vus_peak']=m.group(1) if m else None
    r['thresholds_failed']=re.findall(r'✗ .*',txt)
    r['exit']=re.findall(r'EXIT=(\d+)',txt)
    db=open(f'{S}/{t}/postgres-cpu-connections.txt').read()
    cpu=[float(x) for x in re.findall(r'^\S+ ([\d.]+)%',db,re.M)]
    conns=[int(x) for x in re.findall(r'conns (\d+)',db)]
    r['db_cpu_max']=max(cpu) if cpu else None; r['db_cpu_avg']=round(sum(cpu)/len(cpu),1) if cpu else None
    r['db_conns_max']=max(conns) if conns else None
    vm=[l.split() for l in open(f'{S}/{t}/host-vmstat.txt') if re.match(r'\s*\d',l)][1:]
    idle=[int(v[14]) for v in vm]
    r['host_cpu_max']=100-min(idle) if idle else None; r['host_cpu_avg']=round(100-sum(idle)/len(idle),1) if idle else None
    r['start']=open(f'{S}/{t}/start').read().strip(); r['end']=open(f'{S}/{t}/end').read().strip()
    print(json.dumps(r))
