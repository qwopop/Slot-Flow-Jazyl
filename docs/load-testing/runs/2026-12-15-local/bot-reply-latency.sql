-- Bot reply latency in a window: for each bot reply, the time since the latest customer message before it
-- (messages close together are answered once, by design). Plus conversations still waiting at the window's end.
with o as (
  select m.conversation_id, m.created_at as t_out,
    (select max(i.created_at) from messages i where i.conversation_id = m.conversation_id and i.direction = 'in' and i.created_at < m.created_at) as t_in
  from messages m where m.direction = 'out' and m.sender = 'bot' and m.created_at between :'t0' and :'t1'
), waiting as (
  select c.id from conversations c
  where exists (select 1 from messages i where i.conversation_id = c.id and i.direction = 'in' and i.created_at between :'t0' and :'t1')
    and not exists (select 1 from messages x where x.conversation_id = c.id and x.direction = 'out'
                    and x.created_at > (select max(i.created_at) from messages i where i.conversation_id = c.id and i.direction = 'in' and i.created_at <= :'t1'))
)
select count(*) as replies,
  round(percentile_cont(0.5) within group (order by extract(epoch from t_out - t_in))::numeric, 2) as p50_s,
  round(percentile_cont(0.95) within group (order by extract(epoch from t_out - t_in))::numeric, 2) as p95_s,
  round(percentile_cont(0.99) within group (order by extract(epoch from t_out - t_in))::numeric, 2) as p99_s,
  (select count(*) from waiting) as conversations_waiting
from o where t_in is not null;
