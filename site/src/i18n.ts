// Every claim here comes from README.md, PRIVACY.md or docs/limitations.md.
// A change in the extension's behaviour has to be carried over to this file.

export const REPO = 'https://github.com/icaromol/formmask';

export type Lang = 'en' | 'pt';

export const installCommands = `git clone ${REPO}.git
cd formmask
pnpm install
pnpm build`;

// About the site itself, so not in PRIVACY.md. Shown below it on the privacy pages.
export const thisWebsite = {
  en: {
    id: 'this-website',
    title: 'This website',
    text: "This website counts page views with Vercel Web Analytics, which sets no cookies and sends the data only to this site's own address. It is hosted on Vercel, which logs visits. None of this is in the extension.",
  },
  pt: {
    id: 'este-site',
    title: 'Este site',
    text: 'Este site conta as visitas às páginas com o Vercel Web Analytics, que não usa cookies e envia os dados só para o endereço do próprio site. Ele é hospedado na Vercel, que registra os acessos. Nada disso existe na extensão.',
  },
} as const;

export const ui = {
  en: {
    name: 'English',
    htmlLang: 'en',
    ogLocale: 'en_US',
    skip: 'Skip to content',
    navLabel: 'Main',
    theme: ['Theme', 'automatic', 'light', 'dark'],
    nav: [
      ['how', 'How it works'],
      ['install', 'Install'],
    ],
    privacy: 'Privacy policy',
    topics: [
      ['your-data/', 'Why use it'],
      ['security/', 'Security'],
      ['guide/', 'Guide'],
      ['limitations/', 'Limitations'],
      ['search/', 'Search'],
    ],
    footer: 'A personal open-source project, not a company. Early development, not released.',
    fontLicense: 'Gabarito font license (OFL)',
    searchLicense: 'MiniSearch license (MIT)',
  },
  pt: {
    name: 'Português',
    htmlLang: 'pt-BR',
    ogLocale: 'pt_BR',
    skip: 'Pular para o conteúdo',
    navLabel: 'Principal',
    theme: ['Tema', 'automático', 'claro', 'escuro'],
    nav: [
      ['how', 'Como funciona'],
      ['install', 'Instalar'],
    ],
    privacy: 'Política de privacidade',
    topics: [
      ['privacidade/', 'Por que usar'],
      ['seguranca/', 'Segurança'],
      ['guia/', 'Guia'],
      ['limitacoes/', 'Limitações'],
      ['busca/', 'Buscar'],
    ],
    footer:
      'Um projeto pessoal de código aberto, não uma empresa. Em desenvolvimento inicial, sem lançamento.',
    fontLicense: 'Licença da fonte Gabarito (OFL)',
    searchLicense: 'Licença do MiniSearch (MIT)',
  },
} as const;

export const landing = {
  en: {
    title: 'FormMask: decide what each website gets to know about you',
    description:
      'Open-source browser extension that answers forms field by field: real, generated, an identity, e-mail alias or nothing. Local encrypted vault.',
    headline: 'Control of your digital life should belong to you.',
    whyTitle: 'Back in your hands',
    why: [
      ['The choice.', 'Websites ask for more than they need. You answer field by field, and optional fields stay empty unless a rule of yours says otherwise.'],
      ['The data.', 'Your vault is encrypted and stays in your browser. The project has no server or accounts, and the extension has no telemetry.'],
      ['The damage.', 'When a company leaks, the data is yours. A site cannot leak what it never got.'],
    ],
    noAds: 'No ads, not now and not later. A personal open-source project that does not sell data.',
    moreTitle: 'Look closer',
    more: [
      ['your-data/', 'Do you use the internet, or does it use you?'],
      ['security/', 'A site cannot leak what it never got'],
    ],
    lead: 'Start by deciding what each website gets to know. A browser extension that handles forms field by field: send your real value, a generated one that stays the same for that site, the made-up data of an identity you created, an e-mail alias, or nothing. Local-first and open source.',
    status: 'Not in any browser store yet. For now you install it from the source code.',
    installCta: 'Install from source',
    sourceCta: 'Read the code',
    whatTitle: 'What it is',
    what: [
      'Instead of handing every site your real name, e-mail and phone, you choose what each one receives.',
      'Your personal data, saved logins and rules live in an encrypted vault inside your browser. There is no server, no account with the project and no telemetry.',
      'The extension makes no network requests unless you connect your own addy.io or SimpleLogin account for e-mail aliases. After that, it talks only to that service (app.addy.io or app.simplelogin.io) and nothing else.',
    ],
    howTitle: 'How it works',
    steps: [
      [
        'Create your vault',
        'Encrypted in the browser and opened with a passphrase of at least 12 characters. In Chrome you can also add a passkey. It locks again after inactivity.',
      ],
      [
        'It recognizes the form',
        'Name, birth date, national ID, gender, e-mail, phone, website, address, work and custom fields you name yourself. Recognition is a best guess.',
      ],
      [
        'You answer each field',
        'Real, generated, ID (an identity), alias or nothing. Optional fields are denied unless a rule of yours says otherwise. Real data is written only after you click, unless you turn on an opt-in setting.',
      ],
      [
        'You can look back',
        'The Dashboard shows which fields went to which site, by field label and kind of data, never by value.',
      ],
    ],
    alsoTitle: 'Also in the box',
    also: [
      'Rules per field type, applied to every site.',
      'Safe Mode, which ignores your saved rules on a built-in list of government and financial domains, and on any site you choose.',
      'Saved logins per site and a random password generator.',
      'Encrypted backup file, with restore and merge between devices.',
    ],
    shotsTitle: 'The extension',
    shotsNote: 'Screenshots of the extension on a test page, with made-up data. Its interface is in English.',
    shots: {
      popup: [
        'Popup: a choice for each field of the form.',
        'Popup listing first name set to Real, last name and e-mail set to Generated and phone set to Nothing, with a fill button.',
      ],
      menu: [
        'Buttons beside the fields offer only an alias, a generated value or an identity, never your real data.',
        'Sign-up form with mask buttons beside the first name, last name and e-mail fields and the e-mail menu open, offering Alias, Generated and ID.',
      ],
      dashboard: [
        'Dashboard: who knows what about you.',
        'Dashboard with the tabs Who knows what, Personal data, Identities, Backup and Settings, showing three test sites, each with first name and last name set to Generated and e-mail and phone set to Nothing.',
      ],
    },
    installTitle: 'Install from source',
    installNeeds: 'You need git, Node.js 24 and pnpm.',
    chromeTitle: 'Chrome, Edge, Brave',
    chrome:
      'Open chrome://extensions, turn on Developer mode, choose “Load unpacked” and select the .output/chrome-mv3 folder.',
    firefoxTitle: 'Firefox 140 or later',
    firefox:
      'Run pnpm build:firefox, open about:debugging#/runtime/this-firefox, choose “Load Temporary Add-on” and select manifest.json inside .output/firefox-mv2. Firefox removes it when it closes. Passkey unlock does not work in Firefox.',
    installAfter: 'Then click the toolbar icon to create your vault.',
    guide: 'User guide',
    limitsTitle: 'What it cannot do',
    limits: [
      [
        'It does not make you anonymous.',
        'It does not hide your IP address, browser fingerprint, DNS lookups, cookies or network traffic. It is not a VPN, Tor or a tracker blocker.',
      ],
      [
        'A malicious site can capture what is filled.',
        'The check that a field is visible is a best effort, so a hostile page can get a value written into a field you cannot see. Keep “Fill real data automatically” off (the default).',
      ],
      [
        'A page can tell the extension is installed',
        'by the buttons it draws. A page built for it can also trick you into clicking one, which writes an alias, a generated value or the values of an identity, never a real one.',
      ],
      [
        'It does not see every form.',
        'Forms added after the page loads are not in the popup and are not filled automatically. Forms inside frames and fields outside a form element are not seen.',
      ],
      [
        'Field recognition is a heuristic',
        'based on field attributes and on English and Portuguese labels. It can be wrong or miss a field.',
      ],
      [
        'Safe Mode is incomplete.',
        'Its list of domains is fixed, so many banks, governments and payment sites are missing.',
      ],
      [
        'Some things are kept in plain form.',
        'The popup shows saved passwords in plain text, a captured login waits unencrypted in session memory until it is saved or discarded, and the optional dev log is not encrypted.',
      ],
      [
        'Not built yet:',
        'biometric authorization, passkeys for websites and sync between devices.',
      ],
      [
        'Tested mostly in Chrome.',
        'The browser tests of the visibility check cover Chrome only.',
      ],
    ],
    limitsFull: 'Read the full list of limitations',
  },
  pt: {
    title: 'FormMask: decida o que cada site fica sabendo sobre você',
    description:
      'Extensão de navegador de código aberto que responde formulários campo a campo: real, gerado, uma identidade, alias de e-mail ou nada. Cofre local criptografado.',
    headline: 'O controle da sua vida digital deveria pertencer a você.',
    whyTitle: 'O que volta para a sua mão',
    why: [
      ['A escolha.', 'Sites pedem mais do que precisam. Você responde campo a campo, e campo opcional fica vazio, a não ser que uma regra sua diga o contrário.'],
      ['Os dados.', 'Seu cofre é criptografado e fica no seu navegador. O projeto não tem servidor nem conta, e a extensão não tem telemetria.'],
      ['O estrago.', 'Quando uma empresa vaza, o dado é seu. Um site não vaza o que nunca recebeu.'],
    ],
    noAds: 'Sem anúncios, nem agora nem depois. Um projeto pessoal de código aberto que não vende dados.',
    moreTitle: 'Veja de perto',
    more: [
      ['privacidade/', 'Você usa a internet. Ou a internet usa você?'],
      ['seguranca/', 'Um site não vaza o que nunca recebeu'],
    ],
    lead: 'Comece decidindo o que cada site fica sabendo. Uma extensão de navegador que trata formulários campo a campo: envie o valor real, um gerado que se mantém igual para aquele site, os dados inventados de uma identidade que você criou, um alias de e-mail, ou nada. Local-first e de código aberto.',
    status: 'Ainda não está em nenhuma loja de extensões. Por enquanto, a instalação é a partir do código-fonte.',
    installCta: 'Instalar a partir do código',
    sourceCta: 'Ler o código',
    whatTitle: 'O que é',
    what: [
      'Em vez de entregar nome, e-mail e telefone reais a todo site, você escolhe o que cada um recebe.',
      'Seus dados pessoais, logins salvos e regras ficam em um cofre criptografado dentro do navegador. Não há servidor, conta no projeto nem telemetria.',
      'A extensão não faz nenhuma requisição de rede, a menos que você conecte sua própria conta addy.io ou SimpleLogin para aliases de e-mail. A partir daí, ela fala só com esse serviço (app.addy.io ou app.simplelogin.io) e mais nada.',
    ],
    howTitle: 'Como funciona',
    steps: [
      [
        'Crie seu cofre',
        'Criptografado no navegador e aberto com uma frase-senha de pelo menos 12 caracteres. No Chrome, também dá para adicionar uma passkey. Ele volta a travar depois de um tempo sem uso.',
      ],
      [
        'A extensão reconhece o formulário',
        'Nome, data de nascimento, documento de identificação, gênero, e-mail, telefone, site, endereço, trabalho e campos personalizados que você nomeia. O reconhecimento é uma estimativa.',
      ],
      [
        'Você responde cada campo',
        'Real, gerado, ID (uma identidade), alias ou nada. Campos opcionais são negados, a menos que uma regra sua diga o contrário. Dado real só é escrito depois do seu clique, a não ser que você ligue uma opção que vem desligada.',
      ],
      [
        'Você pode conferir depois',
        'O painel mostra quais campos foram para qual site, pelo rótulo e pelo tipo de dado, nunca pelo valor.',
      ],
    ],
    alsoTitle: 'Também vem junto',
    also: [
      'Regras por tipo de campo, válidas para todos os sites.',
      'Modo seguro, que ignora suas regras salvas em uma lista embutida de domínios de governo e finanças, e em qualquer site que você marcar.',
      'Logins salvos por site e gerador de senhas aleatórias.',
      'Arquivo de backup criptografado, com restauração e junção entre dispositivos.',
    ],
    shotsTitle: 'A extensão',
    shotsNote: 'Capturas da extensão em uma página de teste, com dados fictícios. A interface dela é em inglês.',
    shots: {
      popup: [
        'Popup: uma escolha para cada campo do formulário.',
        'Popup com nome marcado como Real, sobrenome e e-mail como Generated (gerado) e telefone como Nothing (nada), com o botão de preencher.',
      ],
      menu: [
        'Os botões ao lado dos campos só oferecem alias, valor gerado ou uma identidade, nunca seu dado real.',
        'Formulário de cadastro com botões de máscara ao lado dos campos de nome, sobrenome e e-mail e o menu do e-mail aberto, oferecendo Alias, Generated (gerado) e ID (uma identidade).',
      ],
      dashboard: [
        'Painel: quem sabe o quê sobre você.',
        'Painel com as abas Who knows what (quem sabe o quê), Personal data (dados pessoais), Identities (identidades), Backup e Settings (ajustes), mostrando três sites de teste, cada um com nome e sobrenome como Generated (gerado) e e-mail e telefone como Nothing (nada).',
      ],
    },
    installTitle: 'Instalar a partir do código',
    installNeeds: 'Você precisa de git, Node.js 24 e pnpm.',
    chromeTitle: 'Chrome, Edge, Brave',
    chrome:
      'Abra chrome://extensions, ligue o Modo do desenvolvedor, escolha “Carregar sem compactação” e selecione a pasta .output/chrome-mv3.',
    firefoxTitle: 'Firefox 140 ou mais novo',
    firefox:
      'Rode pnpm build:firefox, abra about:debugging#/runtime/this-firefox, escolha “Carregar extensão temporária” e selecione o manifest.json dentro de .output/firefox-mv2. O Firefox remove a extensão ao fechar. O desbloqueio por passkey não funciona no Firefox.',
    installAfter: 'Depois, clique no ícone da extensão na barra para criar seu cofre.',
    guide: 'Guia do usuário',
    limitsTitle: 'O que ela não faz',
    limits: [
      [
        'Ela não deixa você anônimo.',
        'Não esconde seu IP, a impressão digital do navegador, consultas DNS, cookies nem o tráfego de rede. Não é VPN, Tor nem bloqueador de rastreadores.',
      ],
      [
        'Um site malicioso pode capturar o que é preenchido.',
        'A checagem de que um campo está visível é o melhor possível, mas não garantida: uma página hostil pode conseguir um valor em um campo que você não vê. Deixe “Fill real data automatically” desligado (o padrão).',
      ],
      [
        'Uma página percebe que a extensão está instalada',
        'pelos botões que ela desenha. Uma página feita para isso também pode induzir você a clicar em um deles, o que escreve um alias, um valor gerado ou os valores de uma identidade, nunca um real.',
      ],
      [
        'Ela não enxerga todo formulário.',
        'Formulários adicionados depois do carregamento não aparecem no popup nem são preenchidos sozinhos. Formulários dentro de frames e campos fora de um elemento form não são vistos.',
      ],
      [
        'O reconhecimento de campos é heurístico,',
        'baseado nos atributos do campo e em rótulos em inglês e português. Pode errar ou não ver um campo.',
      ],
      [
        'O modo seguro é incompleto.',
        'A lista de domínios é fixa, então faltam muitos bancos, governos e sites de pagamento.',
      ],
      [
        'Algumas coisas ficam sem criptografia.',
        'O popup mostra senhas salvas em texto puro, um login capturado espera sem criptografia na memória da sessão até ser salvo ou descartado, e o log de desenvolvimento opcional não é criptografado.',
      ],
      [
        'Ainda não existe:',
        'autorização por biometria, passkeys para sites e sincronização entre dispositivos.',
      ],
      [
        'Testada principalmente no Chrome.',
        'Os testes em navegador da checagem de visibilidade cobrem só o Chrome.',
      ],
    ],
    limitsFull: 'Ler a lista completa de limitações',
  },
} as const;
