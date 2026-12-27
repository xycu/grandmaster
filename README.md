# Grandmaster

Run the OpenSpec pipeline by explicit command with a dedicated subagent and model and effort routing for each step.

[Setup and upgrade instructions](https://github.com/xycu/grandmaster). This branch is generated.

Claude Code

    /plugin marketplace add xycu/grandmaster
    /plugin install grandmaster@grandmaster

Codex

    codex plugin marketplace add xycu/grandmaster
    codex plugin add grandmaster@grandmaster

Use Node.js 24+, Git and OpenSpec 2.0.0. Commit the project config and generated skills with propose, apply and verify enabled.
Start a fresh session. In Claude Code run `/grandmaster <change-name>` or `/grandmaster:grandmaster` on a name collision.
In Codex, explicitly select `grandmaster` from the skill picker. The default isolated run pushes a branch and opens a PR for review.

[Moving from OpenSpec 2.0.x](https://github.com/xycu/grandmaster#moving-from-openspec-20x)
Finish active work with the original plugin. Validate Grandmaster before retiring only the old OpenSpec installation.
Keep the original catalog for 10x and save the old plugin and policy for rollback.
