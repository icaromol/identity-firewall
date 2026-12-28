// Every claim here comes from README.md, PRIVACY.md or docs/limitations.md.
// The variants test other openings for the same argument and stay out of search engines.
import type { Lang } from './i18n';

export const slugs = {
  "yourData": {
    "en": "your-data/",
    "pt": "privacidade/",
    "variant": false
  },
  "security": {
    "en": "security/",
    "pt": "seguranca/",
    "variant": false
  },
  "concentration": {
    "en": "security/concentration/",
    "pt": "seguranca/concentracao/",
    "variant": true
  },
  "passwords": {
    "en": "security/passwords/",
    "pt": "seguranca/senhas/",
    "variant": true
  }
} as const;

export type ArgumentKey = keyof typeof slugs;

interface Argument {
  title: string;
  description: string;
  headline: string;
  lead: string;
  note: string;
  blocks: string[][];
  list: [string, string[][]] | null;
  limitsTitle: string;
  limits: string;
}

export const argumentPages = {
  "en": {
    "yourData": {
      "title": "Do you use the internet, or does it use you? · Identity Firewall",
      "description": "Choose what goes into each form: real, generated, ID, e-mail alias or nothing. It does not block ads or trackers.",
      "headline": "Do you use the internet, or does it use you?",
      "lead": "Every sign-up asks for a piece of you. You can start saying no.",
      "note": "This extension controls what goes into forms. It does not block ads or trackers.",
      "blocks": [
        [
          "How a profile gets built",
          "An ad that follows you, an offer that lands at just the right time, an e-mail from a shop you forgot. Part of that starts with what you typed into a form."
        ],
        [
          "Then you can check",
          "The Dashboard shows what each site received."
        ]
      ],
      "list": [
        "On each field, you decide",
        [
          [
            "Real",
            "when the site truly needs it."
          ],
          [
            "Generated",
            "always the same one for that site."
          ],
          [
            "ID",
            "the made-up data of an identity you created."
          ],
          [
            "Alias",
            "one e-mail per site, through your own addy.io or SimpleLogin account. Abused? Turn it off."
          ],
          [
            "Nothing",
            "and the field stays empty."
          ]
        ]
      ],
      "limitsTitle": "The limits",
      "limits": "Cookies, IP address, browser fingerprint and what you type by hand stay out of reach. The alias service sees the sites you use aliases on and the mail it forwards. Aliases can be linked to each other by their domain. Sites given the same identity can link it."
    },
    "security": {
      "title": "A site can't leak what it never got · Identity Firewall",
      "description": "Hand out less real data: generated values, made-up identities, e-mail aliases, one password per site and a vault that stays in your browser.",
      "headline": "A site can't leak what it never got.",
      "lead": "Every place that holds your real data is one more place it can escape from.",
      "note": "",
      "blocks": [
        [
          "Less real data lying around",
          "Where a site does not need the real thing, it gets a generated value, an identity's made-up data, an alias or nothing."
        ],
        [
          "One password per site",
          "A random password generator and saved logins per site."
        ],
        [
          "The vault stays with you",
          "Encrypted in your browser, opened with a passphrase of at least 12 characters (in Chrome, also a passkey). By default it locks after 30 seconds of inactivity. There is no project server to break into."
        ]
      ],
      "list": null,
      "limitsTitle": "Know this first",
      "limits": "The vault concentrates valuable things on your device. A compromised device is outside what the extension protects. A malicious page can capture a filled value. Without a backup, losing the browser profile loses the vault. There has been no external audit. There are no breach alerts."
    },
    "concentration": {
      "title": "How much of your digital life is in other companies' hands? · Identity Firewall",
      "description": "Keep your vault in your own browser and hand each site less of your real data.",
      "headline": "How much of your digital life is concentrated in other companies' hands?",
      "lead": "Your vault can stay in your own browser, and each site can get less.",
      "note": "",
      "blocks": [
        [
          "The vault stays with you",
          "Encrypted in your browser, opened with a passphrase of at least 12 characters (in Chrome, also a passkey). By default it locks after 30 seconds of inactivity. There is no project server to break into."
        ],
        [
          "Less real data lying around",
          "Where a site does not need the real thing, it gets a generated value, an identity's made-up data, an alias or nothing."
        ],
        [
          "One password per site",
          "A random password generator and saved logins per site."
        ]
      ],
      "list": null,
      "limitsTitle": "Know this first",
      "limits": "The vault concentrates valuable things on your device. A compromised device is outside what the extension protects. A malicious page can capture a filled value. Without a backup, losing the browser profile loses the vault. There has been no external audit. There are no breach alerts."
    },
    "passwords": {
      "title": "One leaked password shouldn't open everything · Identity Firewall",
      "description": "A random password and, if you like, a different e-mail alias for each site.",
      "headline": "One leaked password shouldn't open everything.",
      "lead": "When each site has its own password, a leak at one does not hand over the others.",
      "note": "",
      "blocks": [
        [
          "One password per site",
          "A random password generator and saved logins per site."
        ],
        [
          "A different e-mail too",
          "With your own addy.io or SimpleLogin account, each site can get its own alias."
        ],
        [
          "The vault stays with you",
          "Encrypted in your browser, opened with a passphrase of at least 12 characters (in Chrome, also a passkey). By default it locks after 30 seconds of inactivity. There is no project server to break into."
        ]
      ],
      "list": null,
      "limitsTitle": "Know this first",
      "limits": "This covers sites where you actually use a different password. The vault concentrates valuable things on your device. A compromised device is outside what the extension protects. A malicious page can capture a filled value. Without a backup, losing the browser profile loses the vault. There has been no external audit. There are no breach alerts."
    }
  },
  "pt": {
    "yourData": {
      "title": "Você usa a internet. Ou a internet usa você? · Identity Firewall",
      "description": "Escolha o que vai em cada formulário: real, gerado, ID, alias de e-mail ou nada. Não bloqueia anúncios nem rastreadores.",
      "headline": "Você usa a internet. Ou a internet usa você?",
      "lead": "Cada cadastro pede um pedaço seu. Você pode começar a dizer não.",
      "note": "Esta extensão controla o que vai nos formulários. Ela não bloqueia anúncios nem rastreadores.",
      "blocks": [
        [
          "Como um perfil se monta",
          "Um anúncio que te segue, uma oferta que chega na hora certa, um e-mail de uma loja que você nem lembra. Parte disso começa no que você digitou num formulário."
        ],
        [
          "Depois, você confere",
          "O painel mostra o que cada site recebeu."
        ]
      ],
      "list": [
        "Em cada campo, você decide",
        [
          [
            "Real",
            "quando o site precisa mesmo."
          ],
          [
            "Gerado",
            "sempre o mesmo para aquele site."
          ],
          [
            "ID",
            "os dados inventados de uma identidade que você criou."
          ],
          [
            "Alias",
            "um e-mail por site, pela sua conta no addy.io ou SimpleLogin. O site abusou? Desative."
          ],
          [
            "Nada",
            "e o campo fica vazio."
          ]
        ]
      ],
      "limitsTitle": "Os limites",
      "limits": "Cookies, IP, impressão digital do navegador e o que você digita à mão continuam fora do alcance. O serviço de alias vê os sites em que você usa alias e os e-mails que repassa. Aliases podem ser ligados entre si pelo domínio. Sites que recebem a mesma identidade podem ligá-la."
    },
    "security": {
      "title": "Um site não vaza o que nunca recebeu · Identity Firewall",
      "description": "Entregue menos dado real: valores gerados, identidades inventadas, aliases de e-mail, uma senha por site e um cofre que fica no seu navegador.",
      "headline": "Um site não vaza o que nunca recebeu.",
      "lead": "Cada lugar que guarda seu dado verdadeiro é mais um lugar de onde ele pode escapar.",
      "note": "",
      "blocks": [
        [
          "Menos dado real espalhado",
          "Onde o site não precisa do dado verdadeiro, ele recebe um valor gerado, os dados inventados de uma identidade, um alias ou nada."
        ],
        [
          "Uma senha por site",
          "Gerador de senha aleatória e logins salvos por site."
        ],
        [
          "O cofre fica com você",
          "Criptografado no navegador, aberto com frase-senha de pelo menos 12 caracteres (no Chrome, também com passkey). Por padrão, trava após 30 segundos sem uso. Não há servidor do projeto para invadir."
        ]
      ],
      "list": null,
      "limitsTitle": "O que você precisa saber antes",
      "limits": "O cofre concentra coisas valiosas no seu aparelho. Um aparelho comprometido está fora do que a extensão protege. Uma página maliciosa pode capturar um valor preenchido. Sem backup, perder o perfil do navegador é perder o cofre. Não houve auditoria externa. Não há alerta de vazamento."
    },
    "concentration": {
      "title": "Quanto da sua vida digital está nas mãos de outras empresas? · Identity Firewall",
      "description": "Deixe o cofre no seu próprio navegador e entregue menos dado real a cada site.",
      "headline": "Quanto da sua vida digital está concentrada nas mãos de outras empresas?",
      "lead": "Seu cofre pode ficar no seu navegador, e cada site pode receber menos.",
      "note": "",
      "blocks": [
        [
          "O cofre fica com você",
          "Criptografado no navegador, aberto com frase-senha de pelo menos 12 caracteres (no Chrome, também com passkey). Por padrão, trava após 30 segundos sem uso. Não há servidor do projeto para invadir."
        ],
        [
          "Menos dado real espalhado",
          "Onde o site não precisa do dado verdadeiro, ele recebe um valor gerado, os dados inventados de uma identidade, um alias ou nada."
        ],
        [
          "Uma senha por site",
          "Gerador de senha aleatória e logins salvos por site."
        ]
      ],
      "list": null,
      "limitsTitle": "O que você precisa saber antes",
      "limits": "O cofre concentra coisas valiosas no seu aparelho. Um aparelho comprometido está fora do que a extensão protege. Uma página maliciosa pode capturar um valor preenchido. Sem backup, perder o perfil do navegador é perder o cofre. Não houve auditoria externa. Não há alerta de vazamento."
    },
    "passwords": {
      "title": "Uma senha vazada não deveria abrir tudo · Identity Firewall",
      "description": "Uma senha aleatória e, se quiser, um alias de e-mail diferente para cada site.",
      "headline": "Uma senha vazada não deveria abrir tudo.",
      "lead": "Quando cada site tem a própria senha, o vazamento de um não entrega os outros.",
      "note": "",
      "blocks": [
        [
          "Uma senha por site",
          "Gerador de senha aleatória e logins salvos por site."
        ],
        [
          "Um e-mail diferente também",
          "Com a sua conta no addy.io ou SimpleLogin, cada site pode receber um alias próprio."
        ],
        [
          "O cofre fica com você",
          "Criptografado no navegador, aberto com frase-senha de pelo menos 12 caracteres (no Chrome, também com passkey). Por padrão, trava após 30 segundos sem uso. Não há servidor do projeto para invadir."
        ]
      ],
      "list": null,
      "limitsTitle": "O que você precisa saber antes",
      "limits": "Isso vale para os sites em que você de fato usa uma senha diferente. O cofre concentra coisas valiosas no seu aparelho. Um aparelho comprometido está fora do que a extensão protege. Uma página maliciosa pode capturar um valor preenchido. Sem backup, perder o perfil do navegador é perder o cofre. Não houve auditoria externa. Não há alerta de vazamento."
    }
  }
} as unknown as Record<Lang, Record<ArgumentKey, Argument>>;
