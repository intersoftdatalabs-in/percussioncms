# Where PRISM’s rules came from

PercussionCMS case notes for [the PRISM extraction](https://github.com/intersoftdatalabs-in/percussioncms/pull/8916). These records predate the name. They explain design choices without establishing how often the controls succeed.

## When a successful build closed the wrong question

[PR 5614](https://github.com/intersoftdatalabs-in/percussioncms/pull/5614) reported 225 passing tests. The issue asked for a warning-free build. The [reopening comment](https://github.com/intersoftdatalabs-in/percussioncms/issues/2045#issuecomment-6658466274) explains why the evidence fell short. [PR 5977](https://github.com/intersoftdatalabs-in/percussioncms/pull/5977) later reported the final three deprecation warnings falling to zero and checked shortcut behavior.

[PR 5623](https://github.com/intersoftdatalabs-in/percussioncms/pull/5623) records four premature closures and the resulting close gate. This explains why steps 35–36 distinguish integration proof from a tracker state.

## When a quota bought no work

[PR 5731](https://github.com/intersoftdatalabs-in/percussioncms/pull/5731) identifies three ways debt disappeared from the queue. The launcher omitted the quota, small allocations rounded to zero, and product overflow occupied reserved slots. Step 27 captures the allocation principle. [Measuring completed work](PRISM-METRICS.md) answers a separate question.

## When a correction needed another review

In [PR 7482](https://github.com/intersoftdatalabs-in/percussioncms/pull/7482#issuecomment-7294445040), the reviewer reported that the corrected column could still receive the wrong value. The [final review](https://github.com/intersoftdatalabs-in/percussioncms/pull/7482#issuecomment-7295917449) identifies the revised commit. [PR 7599](https://github.com/intersoftdatalabs-in/percussioncms/pull/7599) cites that experience in formalizing merge review. One case shows the value of checking a fix again. It cannot isolate the effect of switching models.

See also [limitations](PRISM-LIMITATIONS.md) and [economics](PRISM-ECONOMICS.md).
