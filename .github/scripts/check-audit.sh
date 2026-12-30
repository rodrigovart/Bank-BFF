#!/bin/bash
# Confere se a auditoria de segurança aprovou o commit do PR que entrou na master em GITHUB_SHA.
# Sem o veredito verde, sai com erro, e a tag não é criada.
set -euo pipefail

# O veredito fica no último commit do PR, e não no commit do merge.
head=$(gh api "repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/pulls" |
  jq -r --arg sha "$GITHUB_SHA" \
    'map(select(.base.ref == "master" and .merged_at != null and .merge_commit_sha == $sha)) | .[0].head.sha // empty')
if [ -z "$head" ]; then
  echo "::error::Este commit não veio de um PR para a master, e por isso não foi auditado."
  exit 1
fi

# Vale a execução mais recente: uma reprovação depois de uma aprovação também conta.
verdict=$(gh api -X GET "repos/$GITHUB_REPOSITORY/commits/$head/check-runs" \
  -f check_name="Auditoria / Veredito" -f filter=all -f per_page=100 |
  jq -r '[.check_runs[] | select(.app.slug == "github-actions")] | sort_by(.id) | last
    | if . == null then "não rodou" elif .status != "completed" then "em andamento" else .conclusion end')

if [ "$verdict" != success ]; then
  echo "::error::A versão não foi gerada: a auditoria de segurança do commit ${head:0:7} não passou ($verdict). Veja o relatório no PR. Depois de resolver, rode a auditoria e este job de novo."
  exit 1
fi
echo "::notice::Auditoria de segurança aprovada no commit ${head:0:7}."
