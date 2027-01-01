---
# sha256 of the PRIVACY.md this translates; the site test fails when it changes.
source: 496b89edd7294fe184d76bb61dc9e5752dcb33ba856a97be17865ee77209d582
---

# Privacidade

O FormMask roda inteiramente dentro do seu navegador. A extensão não usa servidor do projeto,
não pede conta nele e não envia nada a ele. Esta página diz o que a extensão armazena, onde, e o que sai do seu
dispositivo. Ela descreve o código deste repositório; se você mudar o código, confira por conta
própria.

Ela protege seus dados de identidade dos formulários que você preenche, não o seu tráfego de rede.
Veja as [Limitações](https://github.com/icaromol/formmask/blob/main/docs/limitations.md)
(em inglês).

## Uso limitado

O uso das informações recebidas das APIs do Google seguirá a Política de Dados do Usuário da Chrome
Web Store, incluindo os requisitos de Uso Limitado.

Em termos simples: os dados que a extensão manipula são usados apenas para sua única finalidade,
escolher o que os formulários de cada site recebem de você. Eles não são vendidos, não são
transferidos a ninguém, não são usados para publicidade, para avaliar capacidade de crédito ou para
empréstimos, e nenhuma pessoa os lê: o projeto não recebe nada deles. A única exceção é o serviço
de alias que você escolher, addy.io ou SimpleLogin, se você conectar sua própria conta (veja abaixo).

## Primeira execução

Antes de poder criar um cofre, ou restaurar um a partir de um backup, a extensão mostra um
comunicado em palavras simples: o que ela armazena, que isso fica no seu dispositivo, e o que vai
para um serviço de alias se você conectar uma conta. No Dashboard, um botão, **I have read and accept**, é o único
caminho adiante, e a extensão se recusa a criar ou restaurar um cofre até você apertá-lo. A resposta
é guardada nas configurações abaixo. Remover a extensão a remove, e uma nova instalação pergunta de
novo. Até você aceitar, o content script ainda olha a estrutura dos formulários (veja abaixo): a
lista de sites com formulários, e a estrutura desses formulários, ficam em memória até o navegador
fechar. Logins enviados e campos enviados não são guardados antes de você aceitar, e nada é
transmitido.

## O que sai do seu dispositivo

**O projeto não recebe nada da extensão.** A extensão não tem telemetria, analytics, relatórios de falha, verificação de
atualização própria nem configuração remota. A lista de sites do Safe Mode é embutida na extensão e
não é baixada.

A extensão não faz **nenhuma requisição de rede, a menos que você conecte uma conta addy.io ou
SimpleLogin** para aliases de e-mail. Depois disso, ela fala só com o endereço do serviço que você
conectou: `https://app.addy.io` ou `https://app.simplelogin.io`. Cada endereço é uma permissão
opcional que o navegador pede para você conceder quando aperta **Authorise access**, e só um serviço
fica conectado por vez; conectar um abre mão da permissão do outro. As permissões opcionais das APIs
de alias nunca cobrem todos os sites, e um servidor próprio (self-hosted) não é suportado. À parte
disso, o content script da extensão tem acesso a toda página `http` e `https`, para detectar e
preencher formulários.

Dados saem do seu dispositivo apenas destas formas, todas iniciadas por você ou pela página em que
você está:

- **O que um site recebe.** Quando a extensão preenche um formulário, a página pode ler os valores
  que ela escreveu, do mesmo jeito que se você os tivesse digitado. Esse é o propósito da extensão,
  e é por isso que você escolhe campo a campo o que enviar. Os scripts de uma página também podem
  ler o que você digita.
- **Aliases de e-mail (opcional).** Se você conectar sua própria conta no
  [addy.io](https://addy.io/privacy/) ou no [SimpleLogin](https://simplelogin.io/privacy/), esse
  serviço recebe sua chave de API a cada requisição, e o endereço de um site quando você cria um
  alias para ele: o endereço é salvo como descrição ou nota do alias
  (`FormMask: https://site.example`). A extensão nunca envia seu cofre, seu e-mail real nem
  qualquer outro dado pessoal. O serviço encaminha os e-mails, então trata essas mensagens conforme
  a política dele.
  - **addy.io:** a extensão também lê o nome de usuário, o plano e os domínios da sua conta, procura
    essa descrição nos seus aliases, e lê ou desativa um alias que ela criou. Aliases novos usam o
    subdomínio do seu nome de usuário (`x@you.anonaddy.me`), então sites que comparam endereços
    podem perceber que eles pertencem à mesma pessoa.
  - **SimpleLogin:** a extensão também lê se sua conta é premium (a resposta traz também o nome e
    o e-mail da conta; a extensão os descarta e guarda só o plano), procura essa nota nos seus
    aliases, e lê ou alterna um alias que ela criou. Aliases novos usam o domínio definido na sua
    conta do SimpleLogin.
- **Arquivo de backup.** Quando você aperta Download backup, o navegador salva um arquivo
  criptografado onde você indicar. O que você faz com esse arquivo é por sua conta. Veja
  [Backup e recuperação](https://github.com/icaromol/formmask/blob/main/docs/backup-and-recovery.md)
  (em inglês).
- **Arquivo de log.** A aba Settings pode baixar o log de desenvolvimento local, depois que
  você confirma sua frase-senha ou passkey. O arquivo não é criptografado.
- **Área de transferência.** O botão Copy em uma senha gerada a coloca na área de transferência do
  sistema.
- **Passkey.** Se você desbloqueia com uma passkey, o navegador e o seu sistema operacional ou
  gerenciador de senhas cuidam dela, como com qualquer passkey. Nada sobre ela é enviado ao projeto.

## O que é armazenado, e onde

### Criptografado: o cofre (`storage.local`)

Fica no armazenamento local de extensões do navegador, criptografado com AES-GCM sob uma chave obtida de uma
chave de dados aleatória. Essa chave só é armazenada criptografada, uma vez sob a sua frase-senha e uma vez
sob cada passkey que você adiciona. São três partes, cada uma criptografada separadamente:

- **Índice:** o segredo raiz, a lista de sites que têm uma identidade, suas regras, os sites de Safe
  Mode que você escolheu, a chave de API e o plano do serviço de alias conectado, e no addy.io o subdomínio, o Privacy
  Ledger (por site: quais campos foram enviados com qual resposta, quais foram negados, os rótulos
  dos campos personalizados enviados, nunca os valores, e quando) e o registro de campos enviados
  (rótulos e o tipo de dado, como e-mail ou telefone, nunca valores, no máximo 500 por site; veja
  [ADR-021](https://github.com/icaromol/formmask/blob/main/docs/adr/ADR-021-submission-history-labels-only.md)).
  "Record which fields are sent" vem ligado e cobre **todos os sites** onde você envia um
  formulário, inclusive o que você digitou à mão: em um site que a extensão nunca preencheu, só os
  campos reconhecidos como dados pessoais são registrados.
- **Dados pessoais:** seu perfil, como você o digitou: nome e sobrenome, data de nascimento,
  documento de identificação, gênero, e-mail, telefone, site, rua, número, complemento, cidade,
  estado, CEP, país, empresa e cargo, e os campos personalizados que você adicionou (um rótulo e um
  valor cada).
- **Suas identidades:** conjuntos de dados inventados para um país (nome e sobrenome, data de
  nascimento, e-mail em example.com, telefone, endereço, empresa e, para o Brasil, um CPF de teste),
  cada um com o nome que você deu, e qual deles é o padrão. Os valores são feitos pela extensão, uma
  vez, com o gerador de números aleatórios do seu navegador, e ficam iguais até você gerá-los de
  novo. A extensão os inventa, mas um telefone brasileiro pode ser de alguém e o CPF de teste pode
  coincidir com o de uma pessoa real. Eles ficam guardados aqui com o resto, e nos arquivos de backup. O
  Privacy Ledger registra apenas o id e o nome da identidade que um site recebeu, nunca os valores.
- **Seu comportamento padrão:** qual resposta o popup pré-seleciona para um campo que nenhuma regra
  responde (Alias e gerado, ID, Real, Ask ou Nothing). Ele só pré-seleciona; nada é preenchido até você
  apertar o botão de preencher.
- **Um bloco por site:** os logins salvos daquele site (uma ou mais contas, cada uma com usuário e
  senha) e seu alias de e-mail.

### Não criptografado (`storage.local`)

Estes ficam em forma simples porque o cofre não pode ser aberto sem eles ou porque não são segredos:

- O salt fixo do app e o chaveiro: os parâmetros de derivação de chave da frase-senha, as cópias
  embrulhadas da chave de dados, e o credential ID de cada passkey (não a passkey em si).
- **A dica da frase-senha**, só se você escrever uma. Ela é lida com o cofre travado, então qualquer
  pessoa que use o perfil do navegador pode lê-la. Não faz parte dos backups.
- **Configurações:** tempo de auto-lock, "Fill real data
  automatically", "Record which fields are sent", o nível de log e se você aceitou o comunicado de
  primeira execução.
- **Tema:** a escolha entre claro e escuro, guardada no `localStorage` das páginas da extensão.
- **O log de desenvolvimento local.** Vem desligado: nada é registrado até você colocá-lo em Info ou
  Debug em Settings. Quando ligado, mantém as últimas 500 entradas. As entradas guardam coisas
  como origens de sites, quantos formulários foram encontrados, tipos de campo e qual resposta uma
  regra escolheu, além de detalhes de erros. A intenção é que não guardem seus valores pessoais nem
  senhas. Elas revelam, sim, quais sites com formulários você visitou, a qualquer pessoa que consiga
  ler seu perfil do navegador. Voltar o nível para Off interrompe novas entradas, e Clear logs apaga
  o que está guardado. Ler e limpar o log na extensão exige o cofre desbloqueado, mas isso não
  criptografa os dados no disco.

### Em memória (`storage.session`)

O navegador mantém isto só enquanto está aberto e apaga quando fecha:

- A chave que desbloqueia o cofre, enquanto ele está desbloqueado, até travar.
- A lista de sites em que formulários foram encontrados nesta sessão, com a estrutura de cada
  formulário: nomes, ids, tipos e rótulos dos campos. Não os valores.
- Um login capturado no envio, incluindo a senha em texto puro, até ser salvo (por você ou pelo aviso
  na página, após alguns segundos) ou descartado (ou até o navegador fechar).
- O endereço de um alias de e-mail recém-criado, para que descartar aquele cadastro possa desativá-lo.
- Registros de campos enviados, quando o cofre estava travado e eles esperam para ser gravados.
- O site e o horário de cada envio cujo registro foi gravado no cofre, para que o Discard saiba se
  ainda há algo a remover.

## O que a extensão lê das páginas

Um content script roda em toda página `http` e `https`. Ele lê:

- A estrutura de cada formulário: tipos, nomes e ids dos campos, dicas de autocomplete e rótulos
  visíveis. Rótulos são texto não confiável da página e têm endereços de e-mail e números longos
  removidos antes de serem registrados.
- No envio, apenas para o registro de campos enviados: o rótulo de cada campo que carrega dado, seu
  tipo de dado pessoal se reconhecido, e se a extensão o preencheu. Isso acontece também para o que
  você digita à mão. Os valores não são enviados.
- No envio de um formulário com campo de senha: os valores digitados, para oferecer salvar um login,
  e os rótulos dos campos de senha, para distinguir uma senha nova da atual.
  Eles vão para o processo em segundo plano da própria extensão, não para a página nem para a rede.
- Quando a página muda, e quando você clica no botão ao lado de um campo ou acima de um formulário:
  a mesma estrutura, de novo, para que formulários adicionados depois ganhem seus botões. Nenhum
  valor.

Depois que existe um cofre, ele também desenha um pequeno botão ao lado de cada campo que reconhece,
dentro de um shadow root fechado que a página não consegue ler. A página consegue ver que o botão
está lá, e portanto que a extensão está instalada e quais dos seus campos ela reconheceu. Os botões e
seus menus são iguais, não importa o que você salvou. O menu diz qual dado preencheria e nunca
contém um valor. Ele oferece apenas um alias, um valor gerado ou os valores inventados de uma identidade: o que você escolhe é enviado pelo
processo em segundo plano da extensão para aquela aba só depois que ele confere o endereço da aba, e
é escrito apenas naquele campo. Nenhum botão na página escreve dados reais, e o processo em segundo
plano recusa um pedido desses; um valor real que você pede é escrito a partir do popup do botão da
barra de ferramentas. O preenchimento automático é separado disso: com "Fill real data
automatically" ligado (vem desligado), ele escreve valores reais quando a página carrega.

Um campo de senha em um formulário também ganha um botão, que só gera uma senha aleatória e a escreve
ali e na confirmação. Depois que um login é enviado, um aviso no canto da página, também em um shadow
root fechado, indica o site e oferece Save e Discard; ele não contém nome de usuário nem senha.

Ele também desenha um botão "Fill with FormMask" acima de cada formulário desses. Um clique nele
escreve, nos campos visíveis do formulário, os valores gerados, aliases e valores de identidade que suas regras e seu
comportamento padrão pré-selecionariam no popup. Um campo cuja resposta é dado real fica
vazio. Com "Always ask" e nenhuma identidade conhecida para o site, ele primeiro pergunta qual
identidade, com um seletor cujo tamanho não depende de quantas identidades você tem, e os nomes são
desenhados só dentro do shadow root fechado, então a página não consegue lê-los. A extensão então lista na página quais rótulos de campo preencheu,
quais falharam, quais ficaram para você preencher pelo botão da barra de ferramentas e quais campos
obrigatórios você precisa preencher à mão. Nenhum valor está nessa lista, e o Privacy Ledger registra
o preenchimento como qualquer outro.

Ele escreve nos campos do formulário apenas os valores que você aprovou, ou que suas regras e
configurações permitem.

## O que a extensão não armazena

- Nenhum histórico de navegação além do listado acima (sites com formulários, sites com uma
  identidade, o ledger, o registro de campos enviados e o log de desenvolvimento).
- Nenhum valor de campos que ela não gerencia.
- Nenhuma conta, endereço de e-mail ou identificador seu em qualquer servidor.

## Apagando seus dados

Remover a extensão remove do navegador os dados que ela armazenou. Dentro da extensão, você pode
limpar o log de desenvolvimento e mudar seus dados pessoais e regras. No Dashboard, com o cofre
desbloqueado, você pode apagar os registros de um site ou de todos (o Privacy Ledger e o registro de
campos enviados) e qualquer login salvo. Desligar o registro de campos enviados interrompe novas
entradas, mas não remove as antigas.

Aliases são desativados pelo Dashboard e apagados no site do serviço de alias; apagar registros não
mexe neles. **Disconnect** (addy.io ou SimpleLogin) em Settings remove a chave armazenada e a
permissão. Arquivos de
backup feitos enquanto conectado ainda contêm a chave.

A exclusão é local. Um site guarda o que já recebeu. O log de desenvolvimento é limpo separadamente,
e a lista de sites que têm uma identidade não é removida. Apagar todos os registros também limpa a
lista de sites que receberam valores gerados e apaga suas identidades. Do usuário de um login apagado, só fica um código que
não pode ser revertido (veja Importando backups). Apagar dados também descarta a cópia guardada para
**Undo last merge** (veja Importando backups). Um arquivo de backup que você salvou continua onde
você o salvou, com o que ele continha na época.

Relate um problema de privacidade como descrito em
[SECURITY.md](https://github.com/icaromol/formmask/blob/main/SECURITY.md) (em inglês).

## Importando backups

A importação lê o arquivo que você escolhe, dentro do seu navegador. Nada é enviado a lugar nenhum.
Para juntar corretamente, o cofre criptografado guarda:

- quando cada item foi alterado ou apagado pela última vez, com o site ou campo a que pertence,
  nunca um usuário, senha ou valor de dado pessoal. Duas contas de um mesmo site são diferenciadas
  por um **código** do usuário, feito com uma chave do seu cofre. O código não pode ser transformado
  de volta no usuário. **Depois que você apaga um login, o código permanece no cofre, criptografado,
  e vai em todo arquivo de backup**, para que uma importação futura saiba qual conta foi apagada.
  Quem consegue abrir seu cofre ou um backup ainda pode conferir se um usuário que ele adivinhar é
  aquele. Um backup feito antes da exclusão ainda contém o usuário;
- as chaves de código dos cofres que você importou, para que as exclusões deles sejam reconhecidas;
- a lista de sites que receberam valores gerados, para que cada um continue recebendo os mesmos.
  **Ela permanece depois que você apaga os registros de um site. Apagar todos os registros a limpa**,
  e um backup mais antigo importado depois não a traz de volta;
- até você resolvê-los, os dois valores de tudo que diferiu, senhas incluídas.

- o estado do cofre logo antes da última importação ou resolução, para que **Undo last merge** possa
  colocá-lo de volta. É uma cópia criptografada de tudo que o cofre contém, senhas incluídas, e só a
  mais recente, com uma descrição curta da ação (pode nomear sites e usuários). Um login que uma
  importação removeu fica nela até então. Ela é apagada quando você desfaz, quando apaga registros,
  um login, um campo personalizado, um campo de dado pessoal ou a conexão com o serviço de alias, quando
  desativa um alias, e quando remove a extensão. Os arquivos de backup não a carregam.

Um arquivo de backup carrega todo o resto, e a chave de API do seu serviço de alias, criptografados.

## Importando senhas de um navegador

**Import passwords from a browser** lê o arquivo de senhas que você exporta do Chrome, Edge, Brave ou
Firefox, no seu dispositivo, dentro da extensão. Nada dele é enviado a lugar nenhum. O texto do
arquivo fica na memória da página Dashboard da extensão só desde o momento em que você o escolhe até
a importação dar certo, você pressionar Cancel ou Close, ou o cofre bloquear. Se a importação falhar,
o texto continua lá para você tentar de novo. Escolher outro arquivo ou fechar a página também o
descarta. A extensão não o armazena, e nenhuma senha dele vai para o Privacy Ledger, o log de desenvolvimento ou um rótulo. O que você importa é salvo no cofre
criptografado como qualquer login salvo, e a cópia guardada para **Undo last merge** passa então a
conter o cofre como ele estava antes (veja Importando backups).

O arquivo que você exportou não está nas mãos da extensão: ele contém todas as senhas em texto puro e
continua no seu disco, e na lixeira, até você apagá-lo. A extensão não pode fazer isso por você.
