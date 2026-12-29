# Requisitos das lojas: Identity Firewall 0.1.0

Links consultados em 28/12/2026. Base do código: o branch do SimpleLogin (PR #34, `77ec7a7`), com as pastas `_locales` e os ícones novos. Nada foi enviado nem publicado.

Legenda: **Pronto**, **Falta**, **Só o Ícaro**.

## Antes de enviar (o que pode travar)

1. **SimpleLogin.** Este material já conta com os dois serviços. O PR #34 precisa estar em `main` antes de gerar o pacote; o `PRIVACY.md` da `main` é o que a loja vai abrir.
2. **CPF gerado válido.** Um revisor pode ler "gera documento" como risco. A ficha diz que é para testar aplicação própria. Avaliação do projeto, não regra: não foi encontrada regra oficial que cite o caso.
3. **Chrome com acesso amplo** (content script em todo `http` e `https`) costuma alongar a revisão. ([review process](https://developer.chrome.com/docs/webstore/review-process))

## Chrome Web Store

| Exigência | Regra | Link oficial | Situação |
| --- | --- | --- | --- |
| Conta de desenvolvedor | Conta Google; o e-mail não pode ser trocado depois. A página sugere um e-mail só para isso. Brasil está na lista de países | [register](https://developer.chrome.com/docs/webstore/register) | **Só o Ícaro** |
| Taxa | Única, US$ 5. O valor está no blog oficial do Chromium (2020); a página de registro só diz "one-time registration fee" | [register](https://developer.chrome.com/docs/webstore/register), [blog](https://blog.chromium.org/2020/03/new-developer-dashboard-and.html) | **Só o Ícaro** |
| Verificação em duas etapas | Obrigatória antes de publicar ou atualizar | [2SV](https://developer.chrome.com/docs/webstore/program-policies/two-step-verification) | **Só o Ícaro** |
| Perfil | Nome do publisher e e-mail de contato verificado. Endereço físico só para quem vende algo | [set up](https://developer.chrome.com/docs/webstore/set-up-account) | **Só o Ícaro** |
| Declaração de comerciante (UE) | Declarar "trader" ou "non-trader" | [trader](https://developer.chrome.com/docs/webstore/program-policies/trader-disclosure) | **Só o Ícaro** |
| Aceite do contrato | Obrigatório para publicar | [terms](https://developer.chrome.com/docs/webstore/terms) | **Só o Ícaro** |
| Pacote | zip com o manifest na raiz, até 2 GB | [publish](https://developer.chrome.com/docs/webstore/publish), [prepare](https://developer.chrome.com/docs/webstore/prepare) | **Falta** gerar (`pnpm zip`) no commit final |
| Nome | `name` do manifest, até 75 caracteres | [name](https://developer.chrome.com/docs/extensions/reference/manifest/name) | **Pronto** (`public/_locales`) |
| Resumo | `description` do manifest, até 132, texto puro | [description](https://developer.chrome.com/docs/extensions/reference/manifest/description) | **Pronto** (EN 110, PT-BR 120, em `public/_locales`) |
| Descrição | Obrigatória, sem spam de palavra-chave. A doc não publica limite de caracteres | [listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing), [listing requirements](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements) | **Pronto** em `listing-en.md` e `listing-pt-BR.md` |
| Categoria e idioma | Escolher no painel | [listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing) | **Falta** preencher |
| Ícone da loja | 128x128 PNG, arte 96x96, borda transparente, funcionar em fundo claro e escuro | [images](https://developer.chrome.com/docs/webstore/images) | **Pronto** [`images/icon-128.png`](images/icon-128.png). Em fundo escuro só há um halo branco leve: conferir. O ícone do pacote (`public/icon/`) tem a mesma proporção |
| Capturas | 1 a 5, 1280x800 ou 640x400, sem margem, cantos retos | [images](https://developer.chrome.com/docs/webstore/images) | **Pronto** 5 em 1280x800, com título |
| Imagem promocional pequena | 440x280. Opcional, mas sem ela o item aparece depois dos que têm | [images](https://developer.chrome.com/docs/webstore/images) | **Pronto** |
| Marquee | 1400x560, opcional | [images](https://developer.chrome.com/docs/webstore/images) | **Pronto** |
| Orientação das promocionais | O Google recomenda evitar texto e muito branco. As daqui têm título curto e fundo branco: é recomendação, não regra | [images](https://developer.chrome.com/docs/webstore/images) | Decisão do Ícaro |
| Vídeo do YouTube | Opcional. A página de imagens diz que só ícone e captura são obrigatórios | [images](https://developer.chrome.com/docs/webstore/images) | Não feito |
| Propósito único | Descrever no painel | [privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) | **Pronto** em `docs/store/chrome-web-store.md` |
| Justificativa de permissões | Uma por permissão do manifest (`storage`, `activeTab`, `idle`, hosts opcionais `app.addy.io` e `app.simplelogin.io`, content script) | [privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy), [permissions](https://developer.chrome.com/docs/webstore/program-policies/permissions) | **Pronto** no mesmo arquivo |
| Código remoto | Declarar; a extensão não usa | [policies](https://developer.chrome.com/docs/webstore/program-policies/policies) | **Pronto** |
| Declaração de dados | Marcar tipos e certificar. Vale mesmo para dado que só fica no aparelho | [user data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) | **Pronto** rascunho; **Só o Ícaro** marca |
| Política de privacidade | URL obrigatória | [user data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) | **Pronto** `PRIVACY.md`. **Falta** confirmar que a URL abre sem login (repo público) |
| Limited Use | Frase afirmativa num site do projeto | [limited use](https://developer.chrome.com/docs/webstore/program-policies/limited-use) | **Pronto** em `PRIVACY.md` |
| Instruções de teste | Só se precisar de credencial ou conta paga | [test instructions](https://developer.chrome.com/docs/webstore/cws-dashboard-test-instructions) | **Pronto** em [`chrome-web-store.md`](chrome-web-store.md) (opcional) |
| Distribuição | Visibilidade pública, não listada ou privada, e países. Mesma revisão nas três | [distribution](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution) | **Só o Ícaro** |
| Código-fonte | Não há envio. Código ofuscado é proibido, minificado é permitido | [policies](https://developer.chrome.com/docs/webstore/program-policies/policies) | **Pronto** |
| Limite de itens | Conta nova publica até 2 extensões | [publish](https://developer.chrome.com/docs/webstore/publish) | Sem impacto |
| Prazo de revisão | Em geral poucos dias, pode levar semanas. Passou de 3 semanas, abrir suporte. Depois de aprovado, há 30 dias para publicar se o envio for adiado | [review](https://developer.chrome.com/docs/webstore/review-process), [publish](https://developer.chrome.com/docs/webstore/publish) | Informativo |

## Firefox Add-ons (AMO)

| Exigência | Regra | Link oficial | Situação |
| --- | --- | --- | --- |
| Conta | Conta Mozilla ligada ao AMO, sem e-mail descartável; nome de exibição no perfil do AMO | [submitting](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/), [accounts](https://extensionworkshop.com/documentation/publish/developer-accounts/) | **Só o Ícaro** |
| Taxa | As páginas consultadas não citam cobrança para enviar | [submitting](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) | Nada a pagar, pelo que foi lido |
| 2FA | Obrigatório para desenvolvedor desde 15/03/2021 (anúncio oficial no fórum da Mozilla) | [aviso](https://discourse.mozilla.org/t/blog-post-two-factor-authentication-required-for-extension-developers/76835) | **Só o Ícaro** (guardar os códigos de recuperação) |
| Contrato e políticas | Aceitar o Distribution Agreement e seguir as políticas | [agreement](https://extensionworkshop.com/documentation/publish/firefox-add-on-distribution-agreement/), [policies](https://extensionworkshop.com/documentation/publish/add-on-policies/) | **Só o Ícaro** |
| Pacote | zip/xpi até 200 MB, passa no validador | [submitting](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) | **Falta** gerar no commit final (`pnpm zip:firefox`). `web-ext lint` deste branch: 0 erros e 5 avisos (os mesmos cinco de [`pending.md`](pending.md)) |
| ID do add-on | Fixo depois da primeira assinatura | [ID](https://extensionworkshop.com/documentation/develop/extensions-and-the-add-on-id/) | **Pronto** `identity-firewall@icaromol.github.io`; **Só o Ícaro** confirma |
| Nome | Até 50 caracteres (código do servidor do AMO) | [models.py](https://github.com/mozilla/addons-server/blob/master/src/olympia/addons/models.py) | **Pronto** |
| Slug | Único, até 30 | mesmo arquivo | **Pronto** `identity-firewall` estava livre na [API do AMO](https://addons.mozilla.org/api/v5/addons/addon/identity-firewall/) (404). Não fica reservado |
| Resumo | Até 250, sem link | [appealing listing](https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/), [models.py](https://github.com/mozilla/addons-server/blob/master/src/olympia/addons/models.py) | **Pronto** (EN 223, PT 230) |
| Descrição | Até 15.000 (código do servidor); dizer o que faz e o que transmite | [policies](https://extensionworkshop.com/documentation/publish/add-on-policies/) | **Pronto** EN e PT-BR |
| Categorias e licença | Até 2 categorias; escolher licença | [submitting](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) | **Pronto** proposta: Privacy & Security, AGPL-3.0-only |
| Suporte | E-mail ou site | [submitting](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) | **Pronto** issues do GitHub |
| Plataformas | Marcar só desktop (Android não testado) | [appealing listing](https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/) | **Só o Ícaro** marca |
| Ícone | Reconhecível, sem letras | [appealing listing](https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/) | **Pronto** `images/icon-128.png` |
| Capturas | Recomendado 1280x800 (1,6:1), um conjunto só; legendas traduzíveis. Sugerem explicar na legenda, não dentro da imagem | [appealing listing](https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/) | **Pronto** com título. **Falta** se quiser capturas tiradas no Firefox (as atuais são do Chromium). Sem título: `docs/store/screenshots/` |
| Imagem promocional | O fluxo de envio não pede | [submitting](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) | Nada a fazer |
| Política de privacidade | Obrigatória se algum dado sai do aparelho; o texto vai colado no campo (até 150.000) | [submitting](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) | **Pronto** `PRIVACY.md` |
| Declaração de dados no manifest | `data_collection_permissions` obrigatório para extensão nova | [consent](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/) | **Pronto** no `wxt.config.ts` (`none` obrigatório; `authenticationInfo` e `browsingActivity` opcionais, iguais para os dois serviços) |
| Interpretação da declaração | Preencher formulário a pedido do usuário não foi contado como coleta | [policies](https://extensionworkshop.com/documentation/publish/add-on-policies/) | **Só o Ícaro** decide (questão aberta em [`firefox-amo.md`](firefox-amo.md)) |
| Justificativa de permissões | Não há campo por permissão no fluxo; vai nas notas ao revisor | [submitting](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) | **Pronto** nas "Reviewer notes" |
| Testes para o revisor | Instruções e credencial quando alguma função exige conta (apelidos pedem chave do addy.io ou do SimpleLogin) | [policies](https://extensionworkshop.com/documentation/publish/add-on-policies/) | **Falta** conta ou chave de teste de um dos serviços: a regra pede credencial, o rascunho atual manda o revisor criar a própria. **Só o Ícaro** |
| Código-fonte | Obrigatório (build empacota e minifica): fontes, README com passos, lockfile; o build precisa sair idêntico. Revisor usa Ubuntu 24.04 ARM64, Node 24.14.0 | [source code](https://extensionworkshop.com/documentation/publish/source-code-submission/) | **Pronto** o procedimento e `scripts/check-sources-build.mjs`. **Falta** rodar no commit final e informar o SO usado |
| Prazo | Assinatura e publicação em até 24 h; mais se cair em revisão manual, que pode ocorrer a qualquer tempo | [signing](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/) | Informativo |

## Peças geradas

| Arquivo em `images/` | Tamanho | Onde usar |
| --- | --- | --- |
| `icon-128.png` | 128x128, com transparência | Chrome (store icon), AMO |
| `screenshot-01` a `05` | 1280x800, RGB | Chrome e AMO |
| `promo-small-440x280.png` | 440x280, RGB | Chrome |
| `promo-marquee-1400x560.png` | 1400x560, RGB | Chrome |

Para gerar de novo: `pnpm build`, `node scripts/store-screenshots.mjs` e `node scripts/store-images.mjs`
(o segundo também desenha os ícones do pacote). Olhe as imagens depois.

## O que só o Ícaro pode fazer, em ordem

1. Criar a conta do Chrome Web Store, ativar a verificação em duas etapas e pagar os US$ 5.
2. Entrar no AMO com a conta Mozilla e ativar o 2FA.
3. Aceitar os dois contratos, escolher publisher, e-mail de contato e status de comerciante.
4. Decidir: ID do Gecko, leitura da declaração de dados do Firefox, chave de teste do serviço de apelido, texto nas promocionais.
5. Marcar as declarações, enviar e publicar.
