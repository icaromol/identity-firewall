---
# sha256 of the docs/user-guide.md this translates; the site test fails when it changes.
source: 6ec014a44fa887a329a7b9d5e4b1abc651693b31d8d568696965917e0634c3ef
---

# Guia do usuário

Este guia cobre o uso diário da extensão. Para instalá-la, veja o
[README](../README.md). Para saber o que ela não consegue fazer, leia [Limitações](limitations.md).

A extensão tem duas telas:

- O **popup**, aberto pelo ícone da barra de ferramentas. Ele trata do site da aba atual.
- O **Dashboard**, aberto pelo ícone de engrenagem no popup. Suas abas são *Who knows what*, *Personal data*, *Identities*, *Backup* e *Settings*, além de *Resolve differences*
  enquanto algo estiver diferente após uma importação. **Lock**, no canto superior, bloqueia o cofre.

## 1. Crie o cofre

Abra o popup. Na primeira vez, pressione **Read and accept**: o Dashboard abre com uma breve declaração de
privacidade em palavras simples (o que a extensão armazena, que isso fica no seu dispositivo e o que vai
para um serviço de alias se você conectar uma conta). Pressione **I have read and accept**; não há cofre,
nem restauração a partir de um backup, até que você faça isso. Isso é perguntado uma única vez. Abra o popup
de novo, digite uma **frase-senha** de **pelo menos 12 caracteres**, repita-a e pressione
**Set up with Passphrase**. Ela é obrigatória. Um medidor estima a dificuldade de adivinhá-la. Você
também pode escrever uma **dica**, mostrada quando pedida enquanto o cofre está bloqueado. **A dica
não é criptografada**: qualquer pessoa que use este navegador pode lê-la. Uma dica que contenha a
frase-senha é recusada.

Logo em seguida, o popup oferece **Turn on Windows Hello / passkey**. O navegador pede que você
crie uma passkey (Windows Hello, Touch ID ou uma chave de segurança) que abre o mesmo cofre.
Ela precisa de um autenticador compatível com a extensão PRF do WebAuthn; se o seu não for, você
recebe um erro e continua usando a frase-senha. Você pode pular com **Not now** e adicioná-la
depois. Se o cofre bloquear antes de você terminar, a oferta desaparece; adicione a passkey depois. Passkeys não estão disponíveis na versão para Firefox.

Não há redefinição de senha nem servidor que possa recuperar o cofre para você. Se você perder
a frase-senha e não tiver uma passkey, o cofre não pode ser aberto. Faça um backup
(veja [Backup e recuperação](backup-and-recovery.md)) antes de depender dele.

Depois que o cofre é desbloqueado, o cartão Vault desaparece e o ícone de cadeado no cabeçalho do
popup assume o lugar: clique nele para bloquear ou, com uma passkey, para desbloquear. Enquanto o cofre está
bloqueado, o popup mostra apenas o cartão Vault: primeiro o botão da passkey, quando você tem
uma, e abaixo dele o campo da frase-senha.

### Adicionar ou remover uma passkey

Dashboard, aba **Settings**, cartão **Unlock methods**, com o cofre desbloqueado. Digite sua
frase-senha novamente e pressione **Add Windows Hello / passkey**, ou **Remove** ao lado de uma
passkey. A frase-senha em si não pode ser removida.

Uma passkey removida não abre mais o cofre. Ela continua listada no Windows ou no seu gerenciador de
senhas até que você a exclua lá.

## 2. Preencha seus dados pessoais

Dashboard, aba **Personal data**. Informe os valores que a extensão pode enviar quando você escolher
"real" e pressione **Save changes**. Os campos são: nome, sobrenome,
data de nascimento, documento nacional de identidade, gênero, e-mail, telefone, site, rua, número, complemento, cidade,
estado, código postal, país, empresa e cargo.
Você não precisa preencher todos. Um campo deixado vazio não pode ser enviado como "real".

Abaixo do perfil, **Custom fields** guarda valores seus para formulários que o perfil não
cobre, como o número do passaporte. Digite um rótulo e um valor e pressione **Add**; edite uma linha e
pressione **Save**, ou **Delete** para excluí-la. Um campo de formulário cujo rótulo, nome ou id contém as palavras do
seu rótulo recebe a oferta desse valor: "Passport number" é oferecido a um campo chamado
`passport_number`, e "Mother's name" a `mother_name` (em vez do seu próprio nome). Um campo
personalizado é sempre sensível. Ele nunca é preenchido automaticamente, digam o que disserem suas regras e mesmo
que "Fill real data automatically" esteja ativado; o popup o inicia em Nothing (em branco quando o formulário
o exige) e oferece apenas Real e Nothing. Preencher com Real escreve o valor. Ele é armazenado criptografado, faz parte do backup
e é mesclado como o restante do perfil.

### Identidades

Dashboard, aba **Identities**. Uma identidade é um conjunto de dados inventados para um país: nome,
data de nascimento, e-mail, telefone, endereço, empresa e, para o Brasil, um CPF. Dê um nome a ela,
escolha o país (Alemanha, Estados Unidos, Reino Unido, França ou Brasil) e pressione **Create
identity**. Cada valor aparece sob o seu rótulo. Os valores são feitos uma vez e ficam iguais
até você pressionar **Generate again**, que substitui todos. **Rename** muda só o
nome. **Delete** pede confirmação antes; um site que já recebeu os valores fica com eles.

**Default identity** é a que um campo respondido com ID recebe quando nenhuma regra indica outra
e o site ainda não recebeu nenhuma. Com **Always ask** não há padrão: vale primeiro a identidade de
uma regra, depois a que o site já recebeu, e a pergunta só aparece quando não há nenhuma das duas.
Se você excluir a padrão, a configuração volta para Always ask. O e-mail de uma identidade é em `example.com`, então
não chega a ninguém. Os telefones vêm de faixas reservadas para ficção, exceto no Brasil, que
não tem nenhuma: uma identidade brasileira tem um **?** ao lado do telefone (passe o mouse ou foque
nele) que avisa isso, porque o número pode ser de alguém. As identidades são armazenadas criptografadas, fazem parte do backup e são mescladas como
o restante do perfil. Para preencher um formulário com uma, responda os campos com **ID** (seção 3).

## 3. Responda campo a campo

Em uma página com formulário, o popup mostra o site, quantos campos encontrou e uma linha por campo que a
extensão reconheceu. Ela reconhece os campos do seu perfil pelo tipo do campo,
`autocomplete`, nome e id e, caso contrário, pelo rótulo visível, em inglês e
português. Os demais campos do formulário não são tocados. Cada linha tem um ícone para o tipo de dado e o rótulo da página. Abaixo dele, quando
se aplica: o tipo em palavras simples ("First name", "E-mail", omitido quando o rótulo já
diz isso) e "optional" se o formulário não parece exigir o campo. As mesmas palavras são
usadas para as respostas em todo o popup e no Dashboard: Real, Alias, Generated, ID, Nothing e Ask. Um campo conta
como obrigatório quando tem o atributo `required`, `aria-required` ou um asterisco no
rótulo.

**Fill by hand** lista, pelo rótulo, os campos obrigatórios que a extensão não tem com o que
preencher: os que ela não reconhece (uma lista suspensa "Annual volume", uma caixa de aceite dos termos) e
os que só podem ser negados (um campo personalizado em uma lista suspensa que não oferece seu valor).
Digite ou escolha esses você mesmo.

Alguns campos guardam mais de uma coisa. Um campo único de nome completo recebe seu nome e
sobrenome unidos por um espaço, e um campo único de endereço recebe as partes do endereço
unidas por vírgulas; um campo chamado `given-name` recebe só o nome, e
`family-name` só o sobrenome. Um campo assim é respondido automaticamente apenas quando todas as partes
que ele contém têm a mesma regra; caso contrário, ele pergunta.

Para uma lista suspensa (país, estado, gênero), "Real" preenche a opção que corresponde ao seu valor
salvo, e nada se o site não oferece essa opção. "Generated" escolhe uma das opções da própria
lista, a mesma em todas as vezes para aquele site. "ID" preenche a opção que
corresponde ao valor da identidade: um país também pelo código ou pelo nome em inglês, português
ou no idioma do próprio país, um estado brasileiro também pelo nome. Se o site não oferece essa
opção, uma Generated é escolhida na lista e registrada como Generated.

Para cada campo você escolhe uma resposta:

| Resposta | O que o site recebe |
|---|---|
| Real | O valor da sua aba Personal data. Só é oferecida se você salvou um. |
| Generated | Um valor inventado, derivado do seu cofre e do site. É o mesmo em todas as vezes para aquele site e diferente entre sites. |
| ID | O valor de uma das suas identidades (seção 2). Um valor que a identidade não tem, como o site, é Generated no lugar. |
| Nothing | Não envia nada. O campo fica vazio. |
| Alias (só e-mail) | Um endereço da sua conta addy.io ou SimpleLogin que encaminha para você. Um por site. |

**ID.** Um formulário é preenchido com uma identidade. Quando um campo é respondido com ID, o popup mostra
um seletor **Identity** abaixo dos campos do formulário, definido com a identidade que este site já recebeu
ou, se não houver, com a sua identidade padrão. Com Always ask e um site que ainda não recebeu nenhuma, ele começa em
"Choose…" e você escolhe uma. Ele também fica em
"Choose…" quando as regras indicam identidades diferentes para os campos do formulário. A escolha vale para todos os campos do formulário respondidos com ID.
O site fica com a identidade que recebeu: na próxima vez, ela é pré-selecionada de novo. "What this site
knows about you" e o Dashboard mostram o nome da identidade, por exemplo `ID "Shopping"`. Um campo
respondido com ID nunca é preenchido quando a página carrega; ele espera o botão de preenchimento.

Para o documento nacional de identidade (National ID), Generated é um dado de teste: um CPF (`000.123.456-XX`) com dígitos verificadores válidos, de modo que
passa na validação. Um número válido pode coincidir com o CPF de uma pessoa real; use-o apenas para testar
suas próprias aplicações.

**Aliases de e-mail.** Escolher Alias antes de ter feito a conexão mostra uma caixa no popup.
Escolha addy.io ou SimpleLogin, crie uma conta gratuita e uma chave de API lá (a caixa tem links para
as duas páginas), pressione **Authorise access to** o host desse serviço e permita o acesso, depois cole
a chave. O campo da chave fica desativado até o acesso ser permitido; se você recusar, a caixa diz
por quê e você pode pressionar o botão de novo. O popup também oferece **Open the Dashboard to
connect**. Você também pode conectar no Dashboard, em Settings. Apenas um serviço fica
conectado por vez: ao escolher o outro, aparece o aviso de que conectá-lo desconecta o primeiro.
Os aliases já criados continuam listados com o seu serviço e continuam preenchendo seus sites; para
desativar um, conecte o serviço dele novamente. O alias é criado quando você pressiona o botão de
preenchimento, nunca só por abrir uma página. Um alias salvo e ativo é reutilizado em visitas posteriores
sem chamar o serviço. Se uma chamada falhar (serviço inacessível, chave recusada ou limite atingido), o
campo de e-mail não é preenchido, os outros campos que você aprovou ainda são, e o popup diz
por quê. O e-mail real nunca é usado no lugar. O Dashboard lista qual site tem qual alias
e permite desativar um deles. Com o addy.io, os novos endereços terminam no subdomínio do seu nome de usuário, então os sites
podem relacioná-los entre si. Não marque e-mails encaminhados como spam (desative o alias
em vez disso). Os [termos](https://addy.io/terms/) do addy.io permitem que ele encerre contas que fazem isso, ou que
mantêm várias contas gratuitas, então mantenha apenas uma por pessoa.

O popup pré-seleciona o que suas regras dizem. Para um campo que nenhuma regra responde, ele
pré-seleciona o seu **Default for every field** (no topo da aba Personal data do Dashboard, usado
para campos sem regra):
**Alias and generated** (o padrão: um alias para e-mail, um valor Generated para todo o
resto), **ID** (os valores de uma identidade), **Real**, **Ask** (o seletor fica em branco) ou **Nothing**. Isso apenas pré-seleciona:
nada é preenchido até você pressionar o botão de preenchimento, e um valor Real ainda precisa desse clique.
Suas próprias regras sempre vencem. Um National ID real nunca é pré-selecionado, e sites em modo seguro
nunca têm um valor pré-selecionado: ali, um campo obrigatório começa em branco, para você escolher, e um
opcional começa em Nothing, assim como os outros campos opcionais. Um campo obrigatório nunca começa em Nothing sem uma regra
sua: se o seu padrão é Nothing, ou a resposta Real não é oferecida, ele começa no
alias ou no valor Generated. Um campo opcional cuja resposta Real não é oferecida
começa em Nothing. A configuração fica guardada no seu cofre, então um backup a leva junto.
Em **More options**, **Deny optional fields** define todos os campos opcionais como Nothing com um
clique. A chave Safe mode e o gerador de senhas também ficam ali.

Pressione o botão de preenchimento para preencher. Ele diz quantos campos vai escrever ("Fill 3 fields", ou
"Fill nothing" quando todas as respostas são Nothing); campos ocultos são ignorados. Depois que você o pressiona, o popup confirma
com uma mensagem curta, e o que o site recebeu é registrado (veja a seção 9). Se você aprovou
pelo menos um campo e nenhum pôde ser escrito (campos ocultos ou cobertos, ou a página mudou),
o popup diz que nada foi preenchido: recarregue a página e tente de novo.

### Campos mostrados antes e depois do preenchimento

- **Antes:** uma linha por campo com a resposta escolhida, e o número de campos no botão. Para um login salvo, "Fill will fill" lista os campos que seriam escritos. Campos que a
  extensão ignoraria não são listados.
- **Depois, quando ela preencheu sozinha:** uma lista "Filled automatically" com cada campo e
  sua resposta.
- **Depois, em todos os casos:** a lista "What this site knows about you" (fechada até você clicar
  no título) e a aba *Who knows what* do Dashboard, que mostram o que cada site recebeu ou
  teve negado (seção 9).

A extensão ignora um campo que não está visível e registra apenas o que realmente escreveu.

### O botão ao lado de um campo

Depois que seu cofre existe, um pequeno botão de escudo aparece à direita de cada campo que a
extensão reconhece (quando não há espaço ali, acima da extremidade direita do campo, ou abaixo dela no
topo da janela). Ele também aparece
em formulários que a página adiciona depois de carregar, os quais o popup não lista. Clique nele e escolha
**Alias**, **Generated** ou **ID** no menu que se abre. Alias é listado apenas para
e-mail, quando addy.io ou SimpleLogin está conectado ou o site já tem um alias. ID mostra
o nome da identidade que vai usar (a que este site recebeu, ou a sua padrão); sem nenhuma das duas,
o menu mostra uma identidade por vez: clique nela para preencher, ou em **Another identity** para a
próxima. ID é listado mesmo antes de você criar uma identidade, e então diz "No identity yet".
**Real não é oferecido na página**: para enviar dados reais, abra o popup pelo botão da barra de ferramentas.
Os botões não consideram seus campos personalizados: um campo que é um dos seus, mas parece um
campo do perfil (um "Mother name" personalizado parece um nome completo), pode receber um botão que oferece um valor
gerado do perfil. Responda seus campos personalizados no popup. Acima das opções, o menu indica o dado
que seria preenchido (por exemplo, **First name**), não importa como a página chame o campo: confira.
Os botões e menus têm a mesma aparência não importa o que você tenha salvo. Para não enviar nada, feche o menu
(clique em outro lugar ou pressione Escape).

Apenas o campo que você escolheu é preenchido, com aquele único valor, e isso é registrado em "What this
site knows about you" como um preenchimento pelo popup. Suas regras e o comportamento padrão
não mudam o que o menu oferece: o clique é a sua escolha. Enquanto o cofre está bloqueado, o
menu pede que você o desbloqueie pelo botão da barra de ferramentas.

O botão ignora um clique feito menos de meio segundo depois de ele aparecer, se mover ou ser coberto
(depois de uma rolagem, por exemplo), e não preenche nada se o campo estiver oculto ou coberto naquele momento, ou se
ele agora pedir outro dado que não o indicado pelo menu; nesse caso, o menu avisa. Uma página não consegue clicar nele nem
ler o menu, mas consegue ver que o botão está ali, e uma página escrita para isso pode levar você a
clicar nele sem vê-lo; isso nunca escreve dados reais. Veja
[Limitações](limitations.md#the-buttons-beside-the-fields).

### Gerar uma senha na página

Um campo de senha em um formulário também tem o botão, a não ser que peça a sua senha atual. O menu
tem **Generate password**: 20 caracteres aleatórios (menos quando o campo aceita menos), escritos
nesse campo e em um campo de confirmação visível. A extensão não conhece as regras de senha do site;
se ele recusar a senha, mude-a à mão.

### O botão acima de um formulário

Acima de cada formulário com campos reconhecidos (no canto superior direito dele, quando o formulário começa no topo
da página) há um botão **Fill with FormMask**. Um clique preenche todos os campos
reconhecidos com o que o popup teria pré-selecionado para eles: sua regra para aquele campo, se houver
uma; caso contrário, o seu comportamento padrão (seção 4). Isso significa que um campo definido como Ask ou Nothing é
deixado vazio, um campo opcional continua bloqueado e, em um site em
modo seguro, nada é preenchido. **Um valor Real nunca é escrito por este botão**: um campo que sua regra
ou o comportamento padrão define como Real fica vazio, tenha você salvado um valor ou não, e
é listado para
você preencher pelo botão da barra de ferramentas. Se um campo é respondido com ID e nem o site nem
o seu padrão indicam uma identidade, um menu **Which identity?** abre antes, uma identidade por vez
como ao lado de um campo, e o formulário é preenchido com aquela em que você clicar. O popup lista apenas os
formulários encontrados quando a página carregou.

Um painel abaixo do botão então diz o que foi **preenchido**, o que **falhou** (o campo estava oculto
ou coberto, a página mudou ou o alias não pôde ser obtido, com o motivo), quais campos
foram **deixados vazios porque são dados reais** e quais **campos obrigatórios você precisa preencher à
mão**. Um campo que está desativado, ou já marcado, escolhido ou digitado, não está em nenhuma das
duas últimas listas. Ele lista apenas rótulos de campos, nunca valores. Cada preenchimento é registrado em "What this site knows
about you". Valem as mesmas proteções do botão ao lado de um campo, exceto que não há
menu. Enquanto o cofre está
bloqueado, o botão pede que você o desbloqueie. Veja
[Limitações](limitations.md#the-button-above-a-form).

## 4. Regras (respostas automáticas)

Dashboard, aba **Personal data**. A lista suspensa ao lado de cada campo define a resposta usada
para todos os sites: **Default**, Real, Generated, ID, Nothing ou **Ask**. Os padrões
embutidos são:

| Campo | Padrão |
|---|---|
| E-mail | Alias se um serviço de alias está conectado e o campo é obrigatório; Ask sem uma conexão |
| Todos os outros campos, incluindo National ID | Ask |

Como a resposta de um campo é escolhida, em ordem:

1. **Safe Mode** para o site: sempre Ask (seção 5).
2. Uma regra para aquele site específico. O mecanismo aceita essas regras, mas ainda não há tela para
   criar uma.
3. Sua regra para o tipo de campo (a lista suspensa acima).
4. Se o campo parece opcional: Nothing.
5. O padrão embutido acima.

National ID nunca é resolvido automaticamente para um valor real: com uma regra Real, ele ainda pergunta. Uma
regra Generated, ID ou Nothing vale para ele como para qualquer outro campo.

Se todos os campos reconhecidos de um formulário têm uma resposta diferente de Ask, o formulário é tratado
sem o popup. Se um único campo ainda precisar de resposta, nada é preenchido
automaticamente e o popup pergunta. O selo do ícone na barra de ferramentas mostra quantos campos estão esperando
por você, mais um para um login capturado que você ainda não salvou.

## 5. Safe Mode

O Safe Mode faz a extensão perguntar sobre todos os campos e ignorar suas regras salvas para o
site. Ele serve para sites em que um erro custa caro.

- **Manual:** no popup, use a chave **Safe mode for this site** em **More options**. O popup
  avisa que o preenchimento automático de identidade está desativado.
- **Automático:** a extensão ativa o Safe Mode sozinha em endereços que parecem ser de
  sites governamentais ou financeiros, usando uma lista fixa embutida na extensão (sem consulta
  à rede). Ela cobre os domínios `.gov`, `.mil` e `.jus`, ramos de governo sob um
  domínio de país (como `gov.br`, `gov.uk`, `gob.mx` e `gouv.fr`), os domínios `.bank` e
  `.b.br` e uma lista curta de empresas financeiras conhecidas. O popup diz
  "Safe mode is on automatically" e a chave não pode ser desligada. A lista fica em
  [`shared/autoSafeMode.ts`](../shared/autoSafeMode.ts).

A lista não é completa, então um site de banco ou de governo que não esteja nela não é
protegido automaticamente. Ative o Safe Mode manualmente nesses casos. O Safe Mode só muda como
os campos do perfil são respondidos. Ele não impede que um login seja capturado
ou preenchido quando você pede.

## 6. Seus dados reais precisam de um clique

Por padrão, um valor "real" nunca é escrito por conta própria. Quando uma regra diz Real, esse
valor espera e só é preenchido depois que você pressiona o botão de preenchimento no popup. Nenhum botão na
página o escreve. Valores Generated
podem ser preenchidos no carregamento da página sem um clique, desde que todos os campos reconhecidos
do formulário tenham uma resposta. Valores de identidade nunca são: uma resposta ID espera um clique.

A extensão também ignora qualquer campo que não consiga confirmar como visível: oculto, coberto, minúsculo ou
fora da tela. Um campo que exige rolagem não é preenchido automaticamente, mas pressionar o botão de preenchimento rola até ele.

### A opção opcional e o seu risco

Dashboard, aba **Settings**, **Fill real data automatically**. Ela vem desativada.
Quando ativada, os campos cuja regra é Real são preenchidos quando a página carrega, sem um clique.
Seu National ID real nunca é preenchido dessa forma.

O risco: uma página maliciosa pode conter um campo que é invisível para você, mas parece
visível para a verificação da extensão, e ler o que é escrito nele. Com essa opção ativada,
isso inclui seus dados reais, e você não veria. Veja
[Limitações](limitations.md). Deixe-a desativada, a menos que você confie nos sites que visita.

## 7. Logins

A extensão guarda uma senha por nome de usuário em cada site, então um site pode ter várias
contas. Salvar um nome de usuário diferente adiciona uma conta; salvar o mesmo nome de usuário de novo
substitui a senha dele. Um site tem no máximo uma passkey.

- **Captura:** quando você envia um formulário com um campo de senha e a extensão reconhece o
  login, nada é salvo ainda. Um aviso no canto superior direito da página oferece **Save** e **Discard**, e um login novo **se salva sozinho depois de 8 segundos** na tela. Quando
  esse usuário já está salvo com outra senha, o botão é **Update** e a senha salva **só muda se
  você apertar** (ou Save no popup). O aviso acompanha você até a página seguinte. Aperte Discard se o site recusou o
  login: isso também remove aquele envio do registro de campos enviados e desativa o alias de e-mail
  criado naquele cadastro. O popup oferece os mesmos Save e Discard. Com o cofre bloqueado nada é
  salvo: desbloqueie pelo botão da barra de ferramentas e o aviso volta a oferecer **Save**.
  Até lá, a senha capturada fica no armazenamento de sessão do navegador. Num formulário de troca
  de senha, a senha nova é a capturada. Se o cofre travou depois de você enviar o login, o Discard
  avisa que não terminou: desbloqueie e aperte de novo.
- **Gerar senha:** em **More options** do popup, **Password generator** cria uma senha aleatória
  de 20 caracteres. Você pode copiá-la, ou informar um site (já preenchido com o
  atual) e um nome de usuário e pressionar **Save credential**.
- **Logins salvos:** o popup mostra um login salvo para o site atual: o nome de usuário e
  a senha em texto puro, e um botão **Fill**. Quando o site tem várias contas, uma
  lista suspensa acima dele escolhe qual é mostrada e preenchida. Fill escreve no formulário de login
  que detectou e antes lista os campos que escreveria.

Um login salvo só é preenchido quando você pressiona Fill. Ainda não há preenchimento automático de login.

### Importar senhas de um navegador

Uma extensão não consegue ler as senhas que um navegador guardou. Para trazê-las, você as exporta do
navegador para um arquivo, e a extensão lê esse arquivo. O arquivo contém **todas as senhas em texto
puro**, então apague-o quando terminar.

1. Exporte o arquivo no navegador:
   - **Chrome, Edge e Brave:** abra o gerenciador de senhas do navegador, depois Configurações, depois
     **Exportar senhas**.
   - **Firefox:** abra `about:logins`, abra o menu, depois **Exportar senhas**.
2. Abra o Dashboard, na aba **Backup**, com o cofre desbloqueado. Em **Import passwords from a
   browser**, escolha o arquivo.
3. Leia a prévia. Nada foi salvo ainda. Ela conta os logins que são novos, diferentes, já salvos e
   ignorados. Lista os novos e os diferentes, e cada linha ignorada com o número da linha da tabela e
   o motivo; os já salvos são apenas contados.
4. Pressione **Import**, ou **Cancel** para não mudar nada. Quando o arquivo não mudaria nada, o
   único botão é **Close**.
5. As notas salvas com as suas senhas **não são importadas**: copie antes as que precisar. Depois
   **apague o arquivo** e esvazie a lixeira. A extensão não pode fazer isso por você, e até você
   fazer, quem puder abrir aquela pasta consegue ler todas as senhas dele.

Um login que o cofre já tem mantém a senha dele. Se o arquivo traz outra senha para ele, o login
aparece como **diferente** e espera em **Resolve differences** até você escolher uma. A importação é
um passo só: **Undo last merge**, na mesma aba, coloca o cofre de volta como estava antes dela. Só
senhas são importadas; veja [Limitações](limitations.md) para o que fica de fora.

## 8. Bloqueio automático

Dashboard, aba **Settings**, **Auto-lock after**: 30 segundos, 1 minuto, 5 minutos,
15 minutos, 30 minutos, 1 hora ou Never. O padrão é **30 segundos**.

Ele usa a detecção de inatividade do navegador para o computador inteiro, não só a atividade na
extensão. O cofre também bloqueia imediatamente quando a tela do sistema operacional é bloqueada, mesmo
que você tenha escolhido Never. Enquanto está bloqueado, o popup pede que você desbloqueie antes de mostrar
qualquer coisa sobre o site atual. A chave que desbloqueia o cofre é mantida no armazenamento de sessão
do navegador, que o navegador apaga quando é fechado.

## 9. O que cada site sabe e o registro dos campos enviados

- **What this site knows about you**, no popup, lista quais campos foram enviados e com
  qual resposta (Real, Alias, Generated, ou ID com o nome da identidade), quais foram negados e a hora do último
  acesso. Guarda nomes de campos e respostas, não os valores. Começa fechado: clique no
  título para abrir.
- **Who knows what**, no Dashboard, responde "quais sites têm meus dados, e quais
  dados". Um cartão por site, com o dia em que ele recebeu
  algo pela última vez e cada tipo de dado listado uma vez em Real, Alias, cada identidade que ele recebeu
  (`ID "Shopping"`), Generated ou Nothing.
  **Details** em um cartão mostra as respostas dadas (para o e-mail, só a última), se o dado foi digitado ou preenchido, a primeira
  e a última data, os logins salvos e o alias do site, e os botões de exclusão. A busca encontra um
  endereço de site ou um tipo de dado. **Filters and totals** mostra quantos sites têm seus dados
  reais, têm dados gerados ou não receberam nada (um site pode contar em mais de um), filtra por tipo
  de dado e por essa categoria, e alterna para **By data type**, que mostra, por exemplo, todos os sites
  que têm seu telefone.
  - **Real** significa que a extensão preencheu seu valor real ou um login salvo, ou que você digitou em
    um campo desse tipo e o enviou. O que você digitou não é comparado com seus dados armazenados.
  - Depois que um site recebeu dados reais, ele permanece em Real, mesmo que você negue depois.
  - **Unknown** é o histórico registrado antes de o tipo de dado ser guardado.
- **Forms sent to this site**, no popup, também fechado até você clicar no título, mostra, para
  cada formulário que você enviou, a hora
  e o nome de cada campo com a palavra "extension" ou "typed", informando se
  foi a extensão que preencheu ou se foi você. Ele guarda apenas o **rótulo** de cada campo, **nunca
  o valor** (veja a [ADR-021](adr/ADR-021-submission-history-labels-only.md)).

Detalhes do registro dos campos enviados:

- Ele é mantido para todo site em que você envia um formulário, inclusive os digitados à mão. Em um site que a
  extensão nunca preencheu, apenas os campos reconhecidos como dados pessoais são guardados.
- O tipo de dado é deduzido da marcação do campo, então pode estar errado ou passar despercebido. Um valor
  que o site preencheu previamente, ou que um gerenciador de senhas preencheu, conta como digitado.
- Ele guarda até 500 entradas por site, criptografadas no cofre, e faz parte dos
  backups. Passando disso, as mais antigas são removidas, mas a evidência mais recente de cada tipo de
  dado, digitado ou preenchido pela extensão, é mantida.
- Endereços de e-mail, números com 5 ou mais dígitos e números com máscara são substituídos por `…`
  nos rótulos. Um rótulo que repete algo que você digitou no mesmo formulário mostra
  `(label hidden)`. Por isso, um rótulo comum às vezes pode parecer em branco.
- Uma caixa de seleção marcada aparece na lista, então uma caixa listada estava marcada.
- Formulários que nunca disparam um evento `submit` do navegador não são registrados.
- Ele pode ser desativado: Settings, **Record which fields are sent**. Isso interrompe novas
  entradas. Não exclui as já armazenadas.

Os filtros não são uma garantia. Veja [Limitações](limitations.md) para saber o que ainda pode acabar
em um rótulo.

### Excluir registros e logins salvos

Dashboard, aba *Who knows what*, em **Details** de um cartão, com o cofre desbloqueado. Todos os botões pedem que você
confirme antes.

- **Delete records**, em um site: remove as entradas desse site no Privacy Ledger e os formulários
  registrados como enviados a ele.
- **Delete all records**: o mesmo para todos os sites. Também apaga a lista de sites que receberam
  valores gerados, que a exclusão dos registros de um único site mantém, e exclui suas identidades. Importar um
  backup mais antigo depois não traz essa lista nem essas identidades de volta.
- **Delete login**, em **Saved logins** no cartão: remove aquele login salvo. Um site com
  várias contas tem uma linha, e um botão, para cada uma. O nome de usuário e a senha são removidos.
  Um código do nome de usuário que não pode ser revertido permanece no cofre e vai para seus arquivos de
  backup, para que a importação de um backup mais antigo não traga a conta de volta (veja
  [Limitações](limitations.md)).

Excluir registros mantém suas regras de firewall, escolhas de Safe Mode e logins salvos. Excluir um
login mantém os registros. Tudo isso é local: **o site fica com o que já
recebeu**, e sua conta lá não é tocada. Não é possível desfazer, exceto restaurando
um backup feito antes. A exclusão também descarta a cópia guardada para **Undo last merge**, para que
desfazer nunca traga de volta o que você excluiu. Desativar um alias também a descarta.

Depois que os registros de um site são excluídos, o histórico deixa de contar esse site como preenchido, então
novos envios ali registram apenas campos reconhecidos como dados pessoais, até que a extensão
o preencha de novo. A lista de campos preenchidos na sessão atual do navegador, mostrada no
popup, não é apagada. Um novo login que você enviar pode ser salvo de novo.

## 10. Outras configurações

- **Local dev log** (Settings): Off, Info ou Debug. O padrão é Off, então nada é
  registrado até você escolher Info ou Debug. Ele serve para
  solução de problemas, fica no seu dispositivo e pode ser visto, apagado e baixado na
  aba Settings. Para baixar, sua frase-senha ou passkey é pedida novamente. Veja
  [Privacidade](../PRIVACY.md).
- **Backup**: veja [Backup e recuperação](backup-and-recovery.md). **Undo last
  merge** devolve o cofre ao estado anterior à última importação ou resolução; tudo o que você
  mudou desde então é perdido. A linha acima do botão diz qual ação será desfeita.
