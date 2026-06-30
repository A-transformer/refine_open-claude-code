description: Simple local smoke validation workflow
stop_on_failure: true
max_runtime_seconds: 300
concurrency: 1

## Step: inspect
type: prompt
List the repository structure and summarize what this project contains. Do not modify files.

## Step: test-plan
type: check
Suggest safe validation commands for this project. Do not run them.

## Step: verify
type: shell
depends_on: test-plan
echo "Verification placeholder — replace with actual validation commands"
