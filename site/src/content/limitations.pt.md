---
# sha256 of the docs/limitations.md this translates; the site test fails when it changes.
source: bc2884d4c8099a5abedb3cd5eb54c1322a38379b9202d777503101f83fe98913
---

# Limitações

O que esta extensão não consegue fazer e os riscos que permanecem depois das suas proteções. Os
motivos do projeto estão no [ADR-020](adr/ADR-020-autofill-visible-only-real-needs-click.md),
no [ADR-021](adr/ADR-021-submission-history-labels-only.md) e no
[modelo de ameaças](threat-model.md).

## Ela não torna você anônimo

A extensão protege os dados de identidade que um formulário recebe. Ela não esconde:

- o seu endereço IP,
- a impressão digital (fingerprint) do seu navegador ou dispositivo,
- as suas consultas de DNS,
- os seus cookies, nem o rastreamento por terceiros,
- o seu tráfego de rede.

Ela não é uma VPN, o Tor nem um bloqueador de rastreadores. Um site ainda pode reconhecer você por
esses meios e por qualquer coisa que você mesmo digitar.

## Um site malicioso pode ler o que é preenchido

A extensão só preenche um campo se a sua verificação de visibilidade disser que ele está visível. A
verificação é um melhor esforço, não uma prova de que uma pessoa vê o campo. Como ela rejeita na
dúvida, é cautelosa, mas uma página hostil ainda pode conseguir que um valor seja escrito em um
campo que você não vê.

Campos que ainda são preenchidos:

- Um campo sob uma sobreposição opaca que tem `pointer-events: none` ou `inert`.
- Um campo pintado por cima pelo `box-shadow` ou `outline` de um elemento vizinho.
- Um campo que `mix-blend-mode` mistura com o fundo.
- Um campo cujo texto, borda e fundo têm todos a cor da página.
- Um campo pequeno, mas real (8x8 px), ou um campo fraco (opacidade 0.1).
- Um campo com uma cobertura que deixa livres os cinco pontos amostrados.
- Um campo que a página esconde depois de ele ter sido verificado, seja antes de ser escrito (por um
  listener que roda na escrita de um campo anterior) ou depois.

Dois ataques conhecidos:

- **Entre dois formulários.** As verificações rodam por formulário e os formulários são preenchidos
  um após o outro. Um listener de uma escrita no primeiro formulário pode revelar um campo escondido
  em um segundo formulário bem a tempo da verificação dele, e escondê-lo de novo depois.
- **No carregamento.** Uma página pode mostrar um campo por cerca de 30 ms enquanto carrega, tempo
  suficiente para ele passar na verificação e ser preenchido, e então escondê-lo.

Portanto, um site malicioso pode capturar o que é preenchido sem que você veja. Esse risco é aceito.
O que você pode fazer:

- Mantenha **Fill real data automatically** desligado (o padrão). Assim, um valor real só é escrito
  depois que você clica, e os preenchimentos automáticos são valores gerados.
- Prefira Generated, uma identidade ou Nothing em sites nos quais você não confia.
- Saiba que, com a opção ligada, valores reais podem ser capturados dessa forma sem um clique.
  O seu National ID real nunca é preenchido dessa forma.

## Os botões ao lado dos campos

Os botões são desenhados em um shadow root fechado, agem somente em um clique real e somente depois
que o botão, a escolha e o campo passam na verificação de visibilidade
([ADR-029](adr/ADR-029-in-page-buttons.md)). O que resta:

- **Uma página consegue saber que a extensão está instalada.** Ela vê o elemento que contém os
  botões, onde eles estão (portanto, quais dos campos dela foram reconhecidos) e quando você clica
  em um. Ela não consegue ler o menu, que nunca contém um valor. Ela pode remover, mover ou mudar o
  estilo dos botões, o que só faz com que parem de funcionar.
- **Nenhum dado real a partir da página.** Os botões oferecem apenas Alias, Generated e ID (os dados
  inventados de uma identidade). Dados reais são
  escritos pelo popup do botão da barra de ferramentas (ou, se você ligou "Fill real data
  automatically", quando a página carrega). O popup lista apenas os formulários encontrados quando a
  página carregou, então um formulário que a página adicionou depois não consegue receber os seus
  dados reais da extensão; digite você mesmo.
- **Você pode ser enganado e preencher um alias ou um valor gerado.** A extensão verifica o botão uma
  vez por quadro de animação e no clique, não o que está de fato pintado, então uma página escrita
  para isso pode cobrir um botão ou uma escolha com outra coisa e descobri-lo quando o seu ponteiro
  chega, ou colocar sobre ele uma cobertura que deixa o ponteiro atravessar (`pointer-events: none`
  ou `inert`). Nesse caso, o seu clique vale. Ele pode escrever um alias, um valor gerado ou os valores de uma identidade,
  nunca um real. O primeiro alias de um site é criado na sua conta addy.io ou SimpleLogin conectada por esse
  clique.
- **Uma página que recebe os valores de uma identidade fica sabendo deles.** Os nomes das suas identidades
  são desenhados só no shadow root fechado, e ID é oferecido, com as mesmas linhas, tendo você alguma ou
  não, então a página não consegue ler a lista nem a quantidade. O que ela recebe são os valores que você
  escolheu escrever, e dois sites que recebem a mesma identidade podem ligá-la, como fariam com um perfil real.
- **Um botão movido para baixo do seu ponteiro.** Um clique em um botão ou menu que se moveu, mudou
  de tamanho, estava coberto ou apareceu no último meio segundo é ignorado, então clicar logo depois
  de rolar a página não faz nada. O mesmo vale para qualquer clique enquanto a página se mantém
  esmaecida. Uma página que move um botão antes disso ainda pode colocá-lo onde você está prestes a
  clicar.
- **Layout.** Um botão pode cobrir um pouco do que está ao lado do campo, às vezes o começo de um
  campo vizinho, que a extensão então pode não preencher. Um campo cortado por uma caixa com rolagem
  ainda mostra o botão fora da caixa. Dentro de um `<dialog>` modal ou de um popover que a página
  exibe na camada superior (top layer) do navegador, os botões ficam cobertos e não fazem nada. Eles
  vêm por último na ordem de navegação pela tecla Tab.
- **Os botões não olham para os campos personalizados.** Responda-os no popup. Um campo seu que
  pareça um campo de perfil ainda recebe um botão, que oferece aquele campo de perfil (a um campo
  personalizado "Mother name" pode ser oferecido um nome completo gerado):
  confira o nome que o menu mostra. Com "Fill real data automatically" ligado, uma página pode notar
  que um campo reivindicado por um campo personalizado foi deixado vazio.
- **Enquanto o cofre está bloqueado**, o menu só pede que você desbloqueie pelo botão da barra de
  ferramentas.
- **Nothing não está no menu.** Para não enviar nada, não escolha nada.
- **O National ID gerado pode ser o número de uma pessoa real.** É um CPF com dígitos verificadores
  válidos ([ADR-032](adr/ADR-032-fake-national-id.md)), então passa na validação e pode coincidir
  com o CPF real de alguém. Use-o apenas para testar as suas próprias aplicações.
- **O telefone de uma identidade brasileira pode ser de alguém.** O Brasil não tem faixa de números
  reservada para ficção, então o celular de uma identidade brasileira é apenas um número de aparência
  válida com o DDD da cidade dela ([ADR-035](adr/ADR-035-identities.md)). O CPF dela pode
  coincidir com o real de alguém pelo mesmo motivo acima.

## Salvar um login e gerar uma senha

- **Um login novo recusado também é salvo**, a não ser que você aperte Discard dentro dos 8
  segundos que o aviso conta ([ADR-037](adr/ADR-037-save-notice-generator-passphrase-hint.md)).
- **Apertar Update, ou Save no popup, substitui a senha salva.** A extensão não guarda cópia da anterior e não há como
  desfazer.
- **Uma senha nova esperando para ser salva não é substituída por um login enviado com o cofre
  bloqueado.** Nessa hora não dá para saber se esse login é o que já está salvo, então ele não é
  capturado. Isso só vale para uma senha que a extensão reconheceu como nova: o campo dela tem
  `autocomplete="new-password"`, ou um nome, id ou rótulo que diz que ela é nova, ou é o outro campo
  de senha de um formulário que marca qual é a senha atual, ou é um dos dois campos de senha de um
  formulário em que um deles é uma confirmação, os dois enviados preenchidos com o mesmo valor. Um campo cujo nome, id ou rótulo diz que recebe a
  senha atual nunca conta. Quando nenhum campo diz que é novo, um formulário com três campos de senha, um deles uma confirmação, e
  nenhum marcado como o da senha atual não é reconhecido, pois pode ser uma troca de senha; nem um
  formulário com um único campo de senha, ou com dois e nenhuma confirmação, ou com dois enviados com valores diferentes ou um deles vazio. Um login enviado com o
  cofre bloqueado pode substituir o que um formulário desses deixou esperando. Só um login espera por site: com o cofre desbloqueado, um
  com uma senha que não está salva o substitui.
- **Uma página pode enviar o próprio formulário** por script; o que ela envia é salvo do mesmo jeito.
- **O aviso pode não aparecer**: uma aba fechada ou levada a uma página onde extensões não rodam não
  salva nada, e dois minutos após o envio nenhum aviso novo aparece: só o popup oferece o login.
- **Um aviso que já está na tela não tem prazo.** Um que espera o desbloqueio continua ali e pode
  salvar o login depois que o cofre for desbloqueado, por mais tarde que seja.
- **O gerador** só é oferecido em campos de senha dentro de um formulário. Ele não conhece as regras
  de senha do site e pode aparecer em um campo de login que não diz pedir a senha atual. Um campo cujo nome
  ou rótulo parece outro segredo (CVV, PIN, código, código de uso único, token, resposta de
  segurança) não ganha o botão, inclusive um "passcode".
- **Códigos de uso único e códigos de cartão não são salvos.** Um campo marcado como `one-time-code`
  ou como dado de cartão, ou com nome desse tipo (OTP, token, 2FA, MFA, CVV, CVC, card), nunca é
  tomado como a senha, então uma senha que fica em um campo com um desses nomes não é oferecida para
  salvar. Um campo que só diz "code" ou "PIN" é salvo quando é o único campo de senha do
  formulário.
- **Uma troca de senha que não diz qual campo é qual** (sem `autocomplete`, nome, id ou rótulo que
  indique a atual ou a nova) é capturada com a primeira senha.
- **A dica da frase-senha não é criptografada.** Qualquer pessoa que use este navegador pode lê-la.

## O botão acima de um formulário

"Fill with FormMask" ([ADR-030](adr/ADR-030-fill-all-button.md)) tem as proteções dos botões ao
lado dos campos, com estas diferenças:

- **Um clique, sem menu.** Uma página que consegue que o botão seja pressionado sem que você tenha
  essa intenção recebe os valores gerados, aliases e valores de identidade que as suas regras e o
  comportamento padrão teriam pré-selecionado. Ela nunca recebe dados reais dessa forma. Só quando um
  campo é respondido com ID e nenhuma identidade é conhecida para o site um menu pergunta antes qual identidade.
- **Um campo definido como Real fica vazio.** O painel o lista para você preencher pelo botão da
  barra de ferramentas, mesmo que você não tenha salvado nenhum valor para ele, para que a página não
  consiga saber quais você salvou.
- **Você não vê as respostas antes.** O painel abaixo do botão, os próprios campos e
  "What this site knows about you" mostram depois o que aconteceu.
- **Um campo obrigatório que ele deixa para você.** Um campo que a extensão não reconhece e qualquer
  campo obrigatório que as suas regras ou o comportamento padrão respondam com Nothing ou Ask (todos
  eles em um site em modo seguro) são listados como "fill by hand". Um campo opcional é bloqueado,
  como em todo lugar.
- **Layout.** O botão fica acima do canto superior esquerdo do formulário, ou no canto superior
  direito quando o formulário começa no topo da página, onde pode cobrir um pouco do formulário.

## Alguns campos legítimos não são preenchidos

A verificação de visibilidade rejeita na dúvida, então você pode ter que digitar alguns campos por
conta própria:

- Um campo que só pode ser alcançado com rolagem não é preenchido automaticamente. Pressionar o botão
  de preenchimento no popup rola até ele.
- Um campo apenas parcialmente na tela, ou parcialmente coberto em um ponto amostrado (um rótulo
  flutuante ou um selo sobre o campo de entrada, um cabeçalho fixo).
- Um campo mais para o lado do que a área visível (viewport).
- Um campo dentro de um contêiner com um `filter` (como em alguns modos escuros e transições), um
  `mask-image` ou um `-webkit-mask-box-image`.
- Um controle personalizado desenhado sobre um input nativo transparente ou minúsculo.

Os testes de navegador para isso rodam no Chrome. A versão para Firefox tem os seus próprios testes
em um Firefox real (`pnpm test:firefox`), que o CI também executa.

## O que o registro de campos enviados ainda pode conter

O histórico de campos enviados registra os rótulos dos campos e o tipo de dado, nunca os valores. Ele
limpa cada rótulo, mas a limpeza não é uma garantia. Um rótulo ainda pode carregar:

- um nome próprio, endereço ou outro texto curto que o site escreve em um rótulo em um novo
  carregamento de página, ou que nunca foi enviado a partir desta página;
- um número de 4 dígitos ou menos na mesma situação;
- um valor que a página reescreve (abreviado, traduzido, parcialmente mascarado ou cortado pelo
  limite de 80 caracteres), de modo que ele não corresponde mais ao que você digitou.

A página já tem esses dados, mas então eles também ficam no histórico e nos backups.

Outros limites desse registro:

- Uma caixa de seleção listada estava marcada. Uma desmarcada não é listada.
- Um formulário enviado sem um evento `submit` do navegador não é registrado. Alguns aplicativos de
  página única enviam assim.
- Um envio feito enquanto o cofre está bloqueado espera na memória e é gravado no próximo
  desbloqueio. Se a sessão do navegador terminar antes de você desbloquear, ele se perde.
- A limpeza também remove informação. Alguns rótulos comuns aparecem como `…` ou `(label hidden)`.
- Ele abrange todos os sites em que você envia um formulário. Em sites que a extensão nunca
  preencheu, apenas os campos reconhecidos como dados pessoais são mantidos, então o cofre lista sim
  esses sites.
- O tipo de dado é um palpite a partir do tipo, nome, id, dica de autocomplete e rótulo do campo.
  Ele pode estar errado (`product_name` conta como um nome) ou não ser identificado. Valores
  pré-preenchidos pelo site ou por um gerenciador de senhas contam como digitados.
- Desligá-lo não apaga o que já está armazenado; os botões de exclusão do Dashboard apagam.

## Formulários que ela não vê

A extensão examina a página uma vez, pouco depois de ela carregar, e somente no frame de nível
superior.

- **Aplicativos de página única e formulários dinâmicos.** Um formulário adicionado à página depois
  desse exame, como um formulário de cadastro renderizado por JavaScript, não está no popup e nunca é
  preenchido automaticamente. Os botões ao lado dos campos dele aparecem, em cerca de meio segundo, e
  o preenchem um campo de cada vez.
- **Formulários de várias etapas.** Se todas as etapas estão na página desde o início, a extensão
  pergunta também sobre os campos das etapas seguintes, mesmo que você ainda não os tenha visto. Uma
  etapa escondida é ignorada no preenchimento, porque os campos dela não estão visíveis. Uma etapa
  que a página só renderiza depois de um clique não é detectada.
- **Formulários dentro de frames.** Um formulário de login servido por um widget de terceiros em um
  iframe não é visto, então pode não ser possível preenchê-lo.
- **Campos fora de um `<form>`.** Apenas campos dentro de um elemento `<form>` são examinados.
- **Envios sem um evento `submit`.** Um login capturado no envio precisa de um evento `submit` real.
  Uma página que envia o formulário a partir de um clique em um botão sem esse evento não é
  capturada.
- **O reconhecimento de campos é uma heurística.** Ele olha para o tipo, o `autocomplete`, o nome e o
  id de um campo, depois o rótulo visível, usando palavras em inglês e português. Um rótulo ainda
  pode ser mal interpretado, ou nomear um campo com palavras que a extensão não conhece. Campos que
  ela não reconhece são deixados como estão; um obrigatório é listado em "Fill by hand" no popup. O
  palpite de "obrigatório ou opcional" também é um palpite: um campo conta como obrigatório pelo
  atributo `required`, por `aria-required` ou por um asterisco no rótulo, então um campo marcado
  apenas por cor, por um asterisco fora do rótulo ou pelo próprio script da página conta como
  opcional. Ela reconhece os dezessete campos do seu perfil (nome e sobrenome, data de nascimento,
  documento de identidade nacional, gênero, e-mail, telefone, site, rua, número, complemento, cidade,
  estado, código postal, país, empresa e cargo) e os campos personalizados que você adiciona,
  correspondidos quando as palavras de um rótulo personalizado aparecem no rótulo, nome ou id de um
  campo. Os outros campos de um formulário não são gerenciados.
- **Campos personalizados sempre perguntam.** Eles nunca são preenchidos automaticamente, e nenhuma
  regra ou configuração muda isso. Eles oferecem apenas Real e Nothing, só são correspondidos depois
  que o cofre é desbloqueado, e a aba "Who knows what" não os lista: o Privacy Ledger guarda apenas
  os rótulos deles.
- **O comportamento padrão apenas pré-seleciona.** "Default for every field" na aba Personal data
  (Alias and generated, ID, Real, Ask ou Nothing) define com o que o popup começa para um campo que nenhuma
  regra responde. Ele nunca preenche por conta própria: você ainda precisa pressionar o botão de
  preenchimento. Ele nunca pré-seleciona um National ID real, e não se aplica a sites em Safe Mode,
  que começam em Nothing, ou em branco quando o formulário exige o campo, nem a campos opcionais,
  cuja resposta embutida é Nothing. Um campo obrigatório nunca começa em Nothing: onde a
  configuração daria Nothing, ele começa em um valor gerado. Uma regra que você definiu sempre vence,
  inclusive uma regra Nothing. Quando um backup é importado em um cofre existente, este dispositivo
  mantém o seu próprio padrão.
- **Fill by hand lista o que o popup sabe.** Ele lista um campo obrigatório que não é reconhecido ou
  que só pode ser respondido com Nothing. Um campo que o botão de preenchimento deixa vazio por outro
  motivo (escondido, um Nothing que você escolheu, uma lista suspensa sem opção que corresponda ao
  seu valor) não é listado.
- **Um campo que contém várias coisas.** Um único campo de nome completo recebe nome e sobrenome
  unidos, e um único campo de endereço recebe as partes do endereço unidas. Ele só é respondido
  automaticamente quando todas as partes seriam respondidas da mesma forma; caso contrário, pergunta.
- **Listas suspensas só aceitam as próprias opções.** Em uma lista suspensa de país, estado ou
  gênero, um valor real preenche a opção que corresponde ao seu valor (pelo valor ou pelo texto dela,
  ignorando maiúsculas e acentos; "male" e "masculino" contam como a mesma coisa) e nada quando
  nenhuma corresponde. Um valor sintético escolhe uma das opções, a mesma todas as vezes para um
  site. ID pega a opção que corresponde ao valor da identidade (um país também pelo código ou pelo nome
  em inglês, português ou no idioma do próprio país; um estado brasileiro também pelo nome); quando a
  lista não oferece nenhuma, uma opção gerada é preenchida e registrada como Generated, então ela pode não
  combinar com o resto da identidade. Apenas as primeiras 400 opções de uma lista suspensa são examinadas.

## O Safe Mode é incompleto

O Safe Mode automático usa uma lista fixa de domínios governamentais e financeiros, mantida dentro
da extensão. Ele não consulta nada, então muitos bancos, governos e sites de pagamento estão
faltando. Ligue o Safe Mode manualmente para esses. Além disso, ele só muda como os campos de perfil
são respondidos; não afeta a captura nem o preenchimento de um login salvo.

## Aliases de e-mail

- **Sites podem relacioná-los.** Com o addy.io, os aliases são criados no subdomínio do seu nome de
  usuário (`x@you.anonaddy.me`), que é só seu. Dois sites que comparem os endereços conseguem saber
  que eles pertencem à mesma pessoa. O SimpleLogin usa o domínio definido na sua conta.
- **addy.io ou SimpleLogin**, um de cada vez, com a sua própria conta. O plano gratuito do addy.io
  tem um destinatário e um limite mensal de banda; o plano gratuito do SimpleLogin para em 10
  aliases. Além dos limites de um serviço, a criação ou o encaminhamento falham.
- **O addy.io pode encerrar a sua conta.** Os [termos](https://addy.io/terms/) dele permitem isso se
  você marcar repetidamente e-mails encaminhados como spam (em vez disso, desative o alias) ou
  mantiver várias contas gratuitas (use apenas uma por pessoa).
- **Um alias por endereço de site** (esquema, host e porta): `www.example.com` e `example.com`
  recebem aliases diferentes.
- **Mudanças feitas no addy.io ou no SimpleLogin não são percebidas.** Um alias excluído ou
  desativado lá continua sendo preenchido a partir do cofre.
- **Outra conta ou outro serviço.** Depois de conectar uma conta diferente, ou o outro serviço (o que
  desconecta o primeiro), os aliases antigos continuam listados com o respectivo serviço e ainda são
  preenchidos, mas não podem ser desativados pela extensão até que a conta original, a que os criou,
  seja conectada de novo. Outra conta no mesmo serviço não basta.
- **O pedido de permissão** pode fechar o popup em alguns navegadores. Abra-o de novo (a permissão é
  lembrada, mas a escolha volta para o serviço conectado, ou para o addy.io se nenhum estiver
  conectado, então, se você autorizou o SimpleLogin, escolha-o novamente para habilitar o campo da
  chave), ou use **Open the Dashboard to connect**.
- Um backup restaurado contém a chave, mas não a permissão: conecte de novo.
- Não há botão para excluir um alias nem para substituir um desativado.

## Passkeys

- **Firefox.** O desbloqueio por passkey da extensão não funciona no Firefox: o navegador rejeita a
  chamada WebAuthn feita a partir do popup da extensão. A versão para Firefox não tem botões de
  passkey; ela usa apenas a frase-senha.
- **Autenticadores.** O desbloqueio por passkey precisa de um que suporte a extensão PRF do WebAuthn.
  Os testes automatizados usam o autenticador virtual do Chromium, não um Windows Hello real. Um
  Windows ou navegador mais antigo pode não oferecer PRF para o Windows Hello; a frase-senha continua
  funcionando.
- **A frase-senha é sempre uma via de entrada.** Adicionar uma passkey não torna o cofre mais difícil
  de atacar offline: a cópia da chave protegida pela frase-senha continua no disco
  ([ADR-022](adr/ADR-022-wrapped-data-key.md)).
- **Cofres e backups antigos.** Um cofre de antes do ADR-022 ou de antes da mudança de nome para
  FormMask não abre, e um arquivo de backup de antes da mudança de nome é recusado; veja
  [Backup e recuperação](backup-and-recovery.md#updating-from-an-earlier-version).
- **Passkeys para sites.** A extensão não cria, não armazena nem usa passkeys para os sites que você
  visita. A única passkey dela é a que desbloqueia o próprio cofre.

## O que a exclusão não faz

- Ela é local. Um site mantém o que já recebeu, e a sua conta nele continua existindo.
- Arquivos de backup feitos antes ainda contêm o que foi excluído, e restaurar um deles traz tudo de
  volta.
- O log de desenvolvimento (limpo separadamente) e a lista de sites que têm uma identidade ainda
  podem citar um site cujos registros e login foram excluídos.
- Os registros são excluídos por site ou todos de uma vez, não uma entrada por vez. Não há botão
  para excluir a identidade de um site.

## Ainda não construído

- **Autorização biométrica.** Nada pede impressão digital ou rosto para liberar um valor. O campo de
  autorização do Privacy Ledger está sempre vazio.
- **Mais interface dentro da página.** Ao lado de um campo há apenas o botão pequeno e o seu menu de
  Alias, Generated e ID (Generate password em um campo de senha), acima de um formulário o botão que o
  preenche, e o aviso de salvar. Um formulário é preenchido com
  uma só identidade: uma identidade diferente por campo ainda não é oferecida. Logins salvos, prévias mascaradas e
  login automático continuam apenas no popup, ou não foram construídos.
- **Regras específicas por site.** O motor de regras suporta regras por site, mas não há tela para
  criá-las. Você pode definir regras por tipo de campo, para todos os sites.
- **Revogar a identidade de um site**, e sincronização entre dispositivos (use um arquivo de backup).

## O que é armazenado em texto simples

Estas fraquezas também são declaradas em [Privacidade](../PRIVACY.md):

- O popup mostra as senhas salvas em texto simples.
- Um login capturado espera, sem criptografia, na memória de sessão do navegador até ser salvo (por
  você ou pelo aviso) ou descartado.
- A dica da frase-senha, se você escrever uma, fica no `storage.local` do navegador.
- O log de desenvolvimento local não é criptografado. Ele vem desligado por padrão; se você o ligar,
  ele guarda origens de sites e tipos de campo, não os seus valores.
- Enquanto o cofre está desbloqueado, a chave que o abre está na memória de sessão do navegador.
  Aquilo de que a extensão defende e não defende em um computador comprometido está no
  [modelo de ameaças](threat-model.md) e no [modelo de segurança](security-model.md).
- Com o bloqueio automático definido como Never, o cofre fica desbloqueado até a tela do sistema
  operacional ser bloqueada ou o navegador ser fechado.

## Importando senhas de um navegador

- A extensão não consegue ler o armazenamento de senhas de um navegador. Você exporta um arquivo do
  navegador, e ele contém todas as senhas em texto puro. A extensão não pode apagá-lo: você o apaga e
  esvazia a lixeira. Até lá, o arquivo está tão exposto quanto qualquer arquivo do seu disco.
- Só senhas são importadas. Endereços, dados de pagamento e de preenchimento automático, passkeys e
  favoritos não estão no arquivo. O arquivo do Chrome, Edge e Brave pode conter as notas salvas com
  as suas senhas (a coluna `note`), e elas **não** são importadas: copie as que precisar antes de
  apagar o arquivo.
- Só a exportação do Chrome, Edge, Brave e Firefox é aceita, lida pelas colunas (`url`, `username`,
  `password`). Um arquivo de outra ferramenta não foi testado e pode ser recusado.
- Linhas de aplicativos, como as entradas `android://`, e outros endereços que não são sites `http:`
  ou `https:` são ignoradas, assim como linhas sem senha, com endereço ilegível ou danificadas. A
  prévia lista cada uma com o número da sua linha da tabela (o cabeçalho é a linha 1, e uma célula
  com quebras de linha não conta como mais linhas).
- Um arquivo com mais de 5 MiB ou com mais de 10.000 linhas é recusado inteiro, assim como um
  arquivo que não seja texto UTF-8.
- Um arquivo dentro desses limites ainda pode não caber no armazenamento da extensão. A prévia não
  verifica isso: a importação então falha, avisa e não salva nada. No Chromium isso aconteceu com
  10.000 sites e senhas de 400 bytes, e com uma segunda importação de 5.000 sites em que todas as
  senhas eram diferentes.
- Um login que o cofre já tem mantém a senha dele. A outra senha do arquivo espera em **Resolve
  differences**. Se você resolver mantendo o valor do cofre e importar o mesmo arquivo de novo, ela
  aparece como diferente outra vez: a importação não lembra o que você resolveu.
- Um login que você apagou volta se o arquivo ainda o tiver.
- **Undo last merge** coloca o cofre de volta como estava, e a cópia que ele guarda contém as senhas
  do cofre antes da importação (veja Importando um backup).

## Importando um backup

- Não há sincronização automática. Um cofre só fica sabendo do outro quando você importa o arquivo
  dele.
- Apenas a última mesclagem ou resolução pode ser desfeita, e desfazer restaura o cofre inteiro: tudo
  o que mudou desde então, neste dispositivo, é perdido. O Dashboard informa qual é essa ação.
  Excluir dados ou desativar um alias descarta o estado armazenado, então depois disso não há nada a
  desfazer. O estado armazenado é uma segunda cópia criptografada do cofre, dentro da cota de
  `storage.local` do navegador.
- Contas com nomes de usuário diferentes no mesmo site são todas mantidas. Quando dois cofres têm o
  mesmo nome de usuário com senhas diferentes, você fica com uma das senhas ao resolver. Mudar um
  nome de usuário é uma conta nova: a antiga permanece até você excluí-la.
- Um login em duas etapas (uma tela só com a senha) é salvo sem nome de usuário. Uma segunda conta
  salva dessa forma no mesmo site substitui a primeira se você apertar Update.
- Um login excluído deixa um código do seu nome de usuário no cofre e em todos os arquivos de backup
  feitos depois, para que uma importação posterior não traga a conta de volta. O código não pode ser
  revertido, mas a chave que o gerou viaja junto com ele: quem conseguir abrir o cofre ou o backup
  pode testar um nome de usuário suposto (o seu endereço de e-mail, por exemplo) contra ele, e vê em
  qual site uma conta foi excluída. Arquivos de backup feitos antes da exclusão ainda contêm o nome
  de usuário e a senha.
- Quando uma importação remove um login, o estado guardado para **Undo last merge** ainda o contém,
  nome de usuário e senha, até você desfazer, excluir algo ou mesclar outra coisa.
- Um site para o qual os dois cofres tinham enviado valores gerados conhece dois conjuntos. Apenas um
  é usado daí em diante: o deste dispositivo, até você escolher.
- Exclusões e mudanças são ordenadas pelo relógio de cada dispositivo. Um relógio errado pode fazer
  uma exclusão ou mudança mais antiga vencer.
- Um backup com uma mudança datada mais de 24 horas à frente do relógio deste dispositivo é recusado,
  tanto na importação quanto na restauração. Um dispositivo cujo relógio já esteve tão adiantado
  mantém essas datas, então os backups dele são recusados até o tempo real alcançá-las.
- Cofres salvos pela última vez por uma versão sem suporte a importação não carregam horários de
  mudança: toda diferença é listada, e uma exclusão feita antes desta versão não é conhecida.
- Um alias criado sob outra conta ou outro serviço de alias que não o conectado não pode ser
  desativado pelo Dashboard.
