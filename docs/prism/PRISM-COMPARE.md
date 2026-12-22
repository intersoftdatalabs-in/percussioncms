# PRISM and spec-driven methods

PRISM, OpenSpec, GitHub Spec Kit, and BMAD solve different jobs. They stack. They do not replace each other.

| | **PRISM** | **OpenSpec** | **GitHub Spec Kit** | **BMAD** |
|---|---|---|---|---|
| Job | Govern agent *labor*: authority, completeness, isolation, review, queue-to-merge | Capture a *change*: proposal → design → delta specs → tasks, then archive into main specs | Capture a *feature*: constitution → spec → plan → tasks → implement | Simulate an agile *org* (analyst, PM, architect, SM, dev) to produce stories and code |
| Binds | How work runs on any change class (Workflow 0–7) | One named change (`openspec/changes/…`) | One feature (`.specify/` + `specs/…`) | Session personas and ceremony |
| Artifacts | Method, Workflow, Annex, Wizard | `proposal.md`, `design.md`, specs, `tasks.md` | `spec.md`, `plan.md`, `tasks.md`, checklists | Agent packs, stories, workflow YAML |
| Proof | Blast-radius proof, companions, close gate, tip proof (step 35) | Spec/task checkboxes; implementation is a later step | Spec quality checklist, then implement | Persona handoffs; proof is whatever the dev agent does |
| Queue / multi-worker | First-class (Phase 7, claim, fail-closed intake) | None | None | Multi-*persona* in one thread, not parallel workspaces |

## Layers

```
Universal Code          moral constitution
PRISM                   agent operating system
project contract        instruction files + Instantiation Annex
OpenSpec or Spec Kit    optional: what this increment means
code + proof            the ship
```

**Spec Kit** is a feature factory: natural language in → stakeholder spec (what/why, not how) → technical plan → task DAG → code. Its constitution constrains *product*. It does not bind isolation, companion completeness, implementer-vs-reviewer, or a close gate.

**OpenSpec** is change-scoped spec-driven development: explore (thinking, no code) → change artifacts → apply → archive into durable specs. Strong rule: do not implement from chat; implement from the change. A filled `tasks.md` can still ship a layer-split increment with no companions and no blast-radius proof.

**BMAD** (Breakthrough Method for Agile AI-Driven Development) is *who speaks*: many specialist agents and a lot of ceremony. It can improve stories. It does not extract a portable gate set.

**PRISM** is *how the factory is allowed to move*: constitution → project contract → portable gates. Change-class completeness, workspace-local proof, human stop on rule diffs, reviewer-held merge, close gate. It does not write a product spec. A repo in any language runs the [new-project wizard](PRISM-WIZARD.md): vendor Universal Code, copy METHOD/Workflow, fill the [annex template](PRISM-ANNEX.md), and run the whole Workflow (steps 1–36). This repository's fill is [PRISM-ANNEX-percussioncms.md](PRISM-ANNEX-percussioncms.md). OpenSpec and Spec Kit stay optional for discovery.

## When to use which

- **PRISM** on every seat, including a one-line fix that never deserved a spec tree.
- **OpenSpec or Spec Kit** when the *product* is underspecified and the increment needs a shared what/why before code.
- **BMAD** when you want persona-heavy discovery. Still run the resulting work through PRISM gates.

Do not fold PRISM into a Spec Kit constitution or an OpenSpec `rules:` block. Labor gates belong in METHOD/Workflow/Annex, not inside feature ceremony.

## What each lacks alone

- Spec Kit / OpenSpec: a green task checkbox is not blast-radius proof; they will not stop shared-store poisoning or self-merge.
- BMAD: ceremony without isolation or a close gate.
- PRISM: will not invent user stories or a data model. Pair it with OpenSpec or Spec Kit for a real product slice.
