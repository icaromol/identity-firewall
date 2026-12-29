---
# sha256 of the docs/backup-and-recovery.md this translates; the site test fails when it changes.
source: 73994b49bc22ca9432abd6a30b6ed16261adb3cea9c339ad6e6b6d0d1446eca2
---

# Backup e recuperação

O cofre existe apenas no seu perfil do navegador. Não há cópia em servidor, então um arquivo de backup
é a única forma de recuperá-lo.

## O que você perde sem um backup

Se qualquer uma destas coisas acontecer e você não tiver backup, o cofre e tudo o que há nele se perdem:

- Você esquece a frase-senha do cofre e não tem nenhuma passkey registrada. Nada pode recuperá-la
  para você.
- Você desinstala a extensão ou limpa os dados dela. O navegador remove os dados armazenados de uma
  extensão quando ela é removida.
- Você perde ou redefine o perfil do navegador ou o computador.

O que vai junto:

- Seus dados pessoais (nome, e-mail, telefone, endereço, data de nascimento, documento de identificação nacional) e suas
  identidades, os conjuntos de dados inventados que você criou.
- Todos os logins salvos.
- O segredo raiz do qual vêm os valores gerados e as chaves por site. Sem
  ele, o mesmo site recebe um valor gerado diferente na próxima vez, então um site que conhece
  um valor gerado anterior deixa de ver o mesmo.
- Suas regras, sua lista do Safe Mode, o Privacy Ledger e o registro dos campos enviados.

## Faça um backup

Dashboard, aba **Backup**, com o cofre desbloqueado:

1. Digite uma frase-senha de backup com pelo menos 12 caracteres. Ela pode ser diferente da frase-senha
   do cofre, e é a única coisa que abre o arquivo.
2. Aperte **Download backup**. O navegador baixa um arquivo JSON.

O arquivo é criptografado com uma chave derivada da frase-senha de backup (Argon2id), e um
salt aleatório novo é usado a cada exportação. A extensão nunca o envia a lugar nenhum. Guarde
o arquivo em um lugar que você controle, e guarde a frase-senha separada dele. Se você perder a
frase-senha de backup, o arquivo não poderá ser aberto.

Um backup é apenas um retrato daquele momento. Faça um novo depois de adicionar logins ou alterar seus dados.
A extensão não faz backups por conta própria.

### O que um backup contém

- O índice do cofre: segredo raiz, metadados de identidade por site, regras, sites do Safe Mode,
  o Privacy Ledger e o registro dos campos enviados.
- Seus dados pessoais.
- Os logins salvos e os aliases de e-mail de todos os sites.
- A conexão com o seu serviço de alias (addy.io ou SimpleLogin), **incluindo a chave de API**. Ela vai dentro da parte criptografada do
  arquivo: quem tiver o arquivo e a frase-senha de backup tem a chave. Se isso puder ter acontecido,
  revogue a chave naquele serviço.
- O que uma importação posterior precisa: quando cada item foi alterado ou excluído (nunca o valor excluído),
  o segredo dos sites que vieram de outro cofre e as diferenças que você ainda não resolveu.
- O salt fixo do app, necessário para derivar novamente as mesmas chaves por site.

### O que ele não contém

- As configurações da aba Settings (tempo de bloqueio automático, as opções de ligar e desligar, o nível de log). Depois de uma
  restauração, elas ficam nos valores padrão.
- O log de desenvolvimento local.
- Seus métodos de desbloqueio. Passkeys e a frase-senha do cofre não são exportadas. Você escolhe uma nova
  frase-senha ao restaurar e adiciona uma passkey de novo. A dica da frase-senha também não é
  exportada, e uma restauração a remove.

## Restaurar

A restauração é para um **cofre vazio**: um perfil do navegador em que esta extensão ainda não tem cofre.
Ela nunca sobrescreve um cofre. Se já existe um cofre ali, use [Import](#import-into-an-existing-vault).

Passos:

1. Instale a extensão e **não** crie um cofre novo.
2. Abra o Dashboard (ícone de engrenagem no popup) e vá até **Backup**. Sem
   cofre, a aba mostra **Restore from backup**.
3. Escolha o arquivo de backup e digite a frase-senha de backup.
4. Digite uma nova frase-senha do cofre com pelo menos 12 caracteres e aperte **Restore + new
   Passphrase**.
5. O cofre é restaurado e desbloqueado. A aba então oferece **Turn on Windows Hello /
   passkey**.

Nada é gravado a menos que a frase-senha esteja correta e o arquivo passe na validação. Uma frase-senha
errada ou um arquivo danificado falha sem alterar nada.

Depois de uma restauração, os mesmos sites recebem os mesmos valores gerados e as mesmas chaves por site,
porque o segredo raiz e o salt são restaurados junto com o cofre.

Passkeys não funcionam na versão para Firefox, então lá não há oferta de passkey.

## Importar para um cofre existente

A importação junta um arquivo de backup ao cofre que você tem. Os dois podem ter sido criados
separadamente. A decisão está no [ADR-024](adr/ADR-024-backup-import-merge.md).

1. Dashboard, **Backup**, **Import a backup into this vault**, com o cofre
   desbloqueado.
2. Escolha o arquivo, digite a frase-senha de backup **dele** e aperte **Preview import**.
3. Leia a lista do que seria adicionado, alterado, removido e deixado para resolver. Nada foi salvo
   ainda.
4. Aperte **Import** ou **Cancel**.

Uma frase-senha errada ou um arquivo danificado não altera nada. O resultado é gravado em um único passo: se
esse passo falhar, o cofre permanece como estava.

Um arquivo que é descriptografado mas não faz sentido (uma entrada de site sob o endereço de outro site, um
segredo corrompido, uma alteração com data mais de 24 horas à frente do relógio deste dispositivo) é recusado
por inteiro. O mesmo vale para a restauração. Se a mensagem mencionar a data, verifique primeiro o relógio deste
dispositivo.

O que acontece com os dados:

- Logins, aliases, regras, sites do Safe Mode, dados pessoais, ledger e histórico dos dois são mantidos.
  Importar o mesmo arquivo de novo não adiciona nada.
- **As exclusões são levadas junto.** Um login, regra, site do Safe Mode, campo de dados pessoais ou registro de site
  excluído em um cofre é removido do outro, a menos que tenha sido alterado lá depois da
  exclusão. Isso vale também para cofres criados separadamente, então leia a prévia.
- **Identidades são unidas pelo id.** Uma identidade presente nos dois cofres que mudou de um lado
  recebe essa mudança; uma que mudou nos dois é uma diferença a resolver; uma excluída em qualquer um dos
  cofres continua excluída, a menos que tenha sido alterada no outro depois da exclusão: aí ela volta,
  sem diferença a resolver. Cada dispositivo mantém a sua própria identidade padrão.
- **Um site mantém os valores gerados que recebeu.** Um site ao qual só o outro cofre tinha enviado algum
  continua recebendo esses.
- A frase-senha do seu cofre, as passkeys e as configurações continuam como estão.

### Resolver diferenças

Quando os dois têm valores diferentes para a mesma coisa (a senha de um nome de usuário em um site, o alias de um site, um campo
de dados pessoais, uma regra, uma identidade, os valores gerados de um site ao qual ambos tinham enviado algum, a conta do serviço de alias), ambos são
mantidos e **o deste dispositivo é usado**. A aba **Resolve differences**, mostrada enquanto algo difere, lista essas diferenças: escolha uma por
uma ou todas de uma vez. As senhas só são mostradas quando você aperta **Show passwords**. O valor que você
deixar de fora é descartado; um valor diferente que chegar depois é listado de novo. Quando dois arquivos trouxeram
valores diferentes para a mesma coisa, escolher todos os outros usa um e deixa o seguinte
listado. Um alias deixado de fora não é excluído no serviço de alias.

### Desfazer a última mesclagem

Antes de uma importação ou uma resolução gravar, o cofre guarda o estado anterior, criptografado, neste
dispositivo ([ADR-028](adr/ADR-028-undo-last-merge.md)). Apenas o mais recente é guardado: a próxima importação
ou resolução o substitui. Uma que não altera nada deixa o estado anterior no lugar. **Undo last
merge**, abaixo de **Import a backup into this vault**, mostra qual ação será desfeita e quando ela foi
feita, pede sua confirmação e devolve aquele estado em um único passo. **Tudo o que mudou desde a mesclagem é
perdido**, incluindo logins, dados pessoais e registros salvos depois. Um site criado pela mesclagem
é removido de novo. Desfazer não guarda nada: a própria ação de desfazer não pode ser desfeita.

O estado guardado é descartado quando você exclui todos os registros ou os registros de um site, exclui um
login ou um campo personalizado, limpa um campo de dados pessoais, desconecta o serviço de alias ou troca para o outro, ou desativa um alias, de modo que
desfazer nunca traz de volta o que você excluiu ou desligou. Ele também desaparece quando você remove a
extensão. Um valor que o desfazer trouxe de volta, se for diferente do que está em um arquivo que você importar depois,
é listado em **Resolve differences** em vez de ser substituído.

## Atualizando de uma versão anterior

Os formatos do cofre e do backup mudaram, primeiro com a
[chave de dados](adr/ADR-022-wrapped-data-key.md) e depois com a mudança de nome para FormMask, que
trocou os rótulos usados para derivar as chaves. Não há migração. Um cofre criado antes dessas
mudanças não abre nesta versão: o popup e o Dashboard avisam isso, e nada é excluído. Um arquivo de
backup feito antes da mudança de nome é recusado, como incompatível, na restauração e na importação.

Esses dados só abrem na versão que os gravou, então o que você quiser manter precisa ser copiado à
mão:

1. **Não remova a extensão.** Se você já atualizou, volte para a versão anterior na mesma pasta.
2. Copie o que precisar: seus dados pessoais, no Dashboard, e cada login salvo, no popup, estando no
   site dele.
3. Remova a extensão, depois instale a nova versão e crie um cofre novo. Removê-la exclui o cofre
   antigo, suas configurações e o log.

O cofre novo tem um novo segredo raiz, então os sites recebem valores gerados diferentes dos de antes.
