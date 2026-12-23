# Does simpler code make lower-cost models more effective?

The hypothesis is that smaller, cohesive methods reduce how much context an agent needs to change behavior safely. A shorter method that hides dependencies across several helpers could have the opposite effect.

## A comparison a team could run

1. Identify modules that underwent complexity cleanup. Record the analyzer version, baseline complexity distribution and test coverage before later tasks begin.
2. Match subsequent work by module, task type and expected scope. Compare changes over time with similar modules awaiting cleanup. Exclude the cleanup changes themselves.
3. Within each group, compare lower-cost and higher-cost initial models under the same review and test policy. Record versions, retries, escalations and human minutes. Quota-driven fallback may select unusual tasks.
4. Compare [first-pass acceptance and 30-day reopenings](PRISM-METRICS.md) alongside cost. Report counts and missing observations. A cheaper first attempt can consume more total effort.

## Worked example with fictional numbers

A completed cohort costs $60 in allocated subscriptions and $15 in additional usage, including failed attempts. Thirty items meet acceptance criteria. Direct provider cost is $75 / 30 = $2.50 per item. Six hours of supervision at an assumed $50 per hour bring the estimate to $375 / 30 = $12.50 per item before infrastructure.

For a shared subscription, document the allocation basis and avoid charging included usage twice. If no item qualifies, report spend and zero acceptances. A flat fee can reduce average cost as volume grows even when model accuracy stays constant.
