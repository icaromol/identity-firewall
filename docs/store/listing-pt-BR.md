# Texto das lojas: português do Brasil

Rascunho. Nada foi publicado. Conferido contra o código com os dois serviços de apelido,
addy.io e SimpleLogin. A ficha tem tradução; a interface da extensão continua em inglês.

## Nome

Identity Firewall

17 caracteres. Limite: 75 (Chrome), 50 (AMO). Vem de `public/_locales/pt_BR/messages.json`.

## Resumo

Chrome (até 132). Vem de `public/_locales/pt_BR/messages.json`, não se edita no painel:

```text
Escolha o que cada site fica sabendo de você: dado real, gerado ou nada, campo por campo. Cofre cifrado no seu navegador.
```

121 caracteres.

AMO (até 250, sem link):

```text
Escolha o que cada site recebe de você: seu dado real, um valor gerado, uma identidade ou nada, campo por campo. Os dados ficam num cofre cifrado no seu navegador. Apelidos de e-mail opcionais, com a sua própria conta do addy.io ou do SimpleLogin.
```

247 caracteres.

## Descrição: Chrome Web Store (texto puro)

A interface da extensão está em inglês.

```text
Muitos cadastros pedem mais do que precisam. Com o Identity Firewall você responde campo por campo: manda o seu dado de verdade, manda um valor gerado que é sempre o mesmo naquele site, manda os dados inventados de uma identidade que você criou, ou não manda nada.

O que dá para fazer

- Guardar seus dados num cofre cifrado dentro do navegador. Ele abre com uma frase-senha de pelo menos 12 caracteres, ou com passkey, se você ativar, e tranca sozinho quando fica parado (30 segundos por padrão).
- Preencher pelo popup da barra, ou pelos botõezinhos ao lado de cada campo reconhecido e em cima do formulário. Os botões dentro da página só escrevem apelido, valor gerado ou os dados inventados de uma identidade, nunca o seu dado real.
- Criar identidades: conjuntos de dados inventados para Alemanha, Estados Unidos, Reino Unido, França ou Brasil, com valores fixos. Marque uma como padrão ou escolha "Always ask". O telefone de uma identidade brasileira não é reservado para ficção e pode ser de alguém.
- Definir uma resposta padrão para cada tipo de dado.
- Ser perguntado sobre todos os campos numa lista de domínios de governo e finanças que vem na extensão, e em qualquer site que você marcar. A lista não é completa.
- Salvar e preencher logins por site, e gerar senhas aleatórias, inclusive no campo de senha de um formulário.
- Ver o que cada site recebeu e quais campos você enviou. O registro guarda o nome do campo, não o que você digitou.
- Criar um apelido de e-mail por site com a sua conta do addy.io ou do SimpleLogin (opcional).
- Exportar um backup cifrado, que restaura num cofre vazio ou se junta a um cofre existente depois de uma prévia.

Campos que ele reconhece: nome e sobrenome, data de nascimento, documento de identidade, gênero, e-mail, telefone, site, endereço, empresa e cargo, mais os campos que você criar (respondidos no popup).

O dado real só entra na página depois de um clique seu, a não ser que você ligue o preenchimento automático. O documento gerado é um CPF com dígitos verificadores válidos, então pode ser o número de alguém de verdade. Use só para testar aplicação sua.

Seus dados

A extensão lê a estrutura dos formulários das páginas que você visita. Quando você envia um formulário, ela pode registrar os nomes dos campos e capturar o login digitado: um aviso na página o salva após alguns segundos, a não ser que você o descarte. O cofre é cifrado. As configurações e o log de diagnóstico, que é opcional, não são. O registro dos campos enviados passa por uma limpeza, mas isso não é garantia: o rótulo de um campo ainda pode levar um nome, um endereço ou outro texto curto.

O projeto não tem servidor nem conta, e a extensão não tem analytics nem anúncio. A extensão só acessa o app.addy.io ou o app.simplelogin.io se você conectar a sua conta, e só o serviço que você conectou. Aí esse serviço recebe a sua chave de API e o endereço de cada site para o qual você criar um apelido.

O que ele não faz

Não deixa você anônimo. Não esconde IP, impressão digital do navegador, consultas DNS, cookies nem tráfego de rede, e não é VPN nem bloqueador de rastreador. O site fica com o que você mandar. Uma página mal-intencionada ainda pode capturar um valor escrito num campo que você não vê. Formulários dentro de frames não são detectados, e os que aparecem depois que a página carrega só funcionam pelos botões dentro da página. Não cria passkey para sites e não sincroniza entre aparelhos.

A interface está em inglês.

Software livre (AGPL-3.0): https://github.com/icaromol/identity-firewall
```

## Descrição: Firefox (AMO)

É o texto do Chrome com uma troca (o desbloqueio por passkey não funciona no Firefox):

```text
- Guardar seus dados num cofre cifrado dentro do navegador. Ele abre com uma frase-senha de pelo menos 12 caracteres e tranca sozinho quando fica parado (30 segundos por padrão).
```

## Legendas das capturas

As imagens em [images/](images/) têm o título em inglês. No AMO há um só conjunto de capturas e a
legenda pode ser traduzida.

1. Apelido ou valor gerado, direto ao lado do campo. O apelido usa a sua conta do addy.io ou do SimpleLogin.
2. Real, gerado ou nada, campo por campo.
3. O que cada site recebeu de você.
4. Seus dados, com uma regra para cada um.
5. Backup cifrado, num arquivo que fica com você.
