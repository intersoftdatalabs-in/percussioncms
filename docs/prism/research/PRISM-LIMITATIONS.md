# What the evidence can establish

Critical notes on [PRISM draft 8916](https://github.com/intersoftdatalabs-in/percussioncms/pull/8916) at the `docs/prism` tip. These are research questions for human review. They introduce no workflow requirements. Known Percussion contract drift (proof ladder vs `clean install`) and merge auto-close before step 35 are recorded in [PRISM-ANNEX-percussioncms.md](../PRISM-ANNEX-percussioncms.md); reconciling them is a human-gated rule change, not a METHOD edit.

| Observation | Remaining uncertainty | Useful check |
|---|---|---|
| Step 27 delegates debt allocation to the project. | The PercussionCMS workflow describes additive capacity rounded up. The triage instructions describe reserved capacity rounded down. | Trace a cycle with 12 product slots and a 20% quota through the launcher and final queue. Which component decides between two and three debt slots? |
| The project allows separate reviewers to share a forge login. | An approval comment alone cannot establish who evaluated which revision. | Compare the review record with the merged revision and record whether the implementer could override the decision. |
| A tracker may close at merge before step 35 finishes. | An interrupted cycle could leave premature closures visible. | Check the next report for reconciliation of items whose integration proof was pending. |
| The method has a filled example in one mature project. | The original operator may supply tacit knowledge missing from the template. | Observe a second team filling the annex and record every question requiring the original operator. |

The [case history](PRISM-LINEAGE.md) explains why controls exist. Estimating their impact also requires comparable work, including abandoned attempts and failed cycles. A rise in reported defects could reflect better detection.
