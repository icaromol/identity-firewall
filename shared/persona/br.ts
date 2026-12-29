// Brazil. Each place is one real address block: a street with a postcode (CEP) that
// belongs to it, its neighbourhood, town, state and the town's area code, taken
// together from a list of real CEPs so they never contradict each other. The house
// number is random and the address is never tied to the made-up name. The names and
// the shape of the sheet follow Aliasfill's country sheets (MIT).
//
// Unlike Germany, the United States, the United Kingdom and France, Brazil has no
// range of telephone numbers reserved for fiction: a number made up here may belong
// to someone, and the interface says so. The CPF is the same test number the Generated
// answer uses (shared/cpf.ts).

import { testCpf } from '../cpf';
import type { CountrySheet, Place } from './sheet';

const block = (
  postcode: string,
  street: string,
  neighbourhood: string,
  city: string,
  region: string,
  areaCode: string,
): Place => ({ city, region, postcodes: [postcode], areaCode, street, neighbourhood });

const places: Place[] = [
  block('08190-461', 'Viela Paulista', 'Vila Itaim', 'São Paulo', 'SP', '11'),
  block('01311-200', 'Avenida Paulista', 'Bela Vista', 'São Paulo', 'SP', '11'),
  block('01310-928', 'Avenida Paulista', 'Bela Vista', 'São Paulo', 'SP', '11'),
  block('13012-909', 'Avenida Francisco Glicério', 'Centro', 'Campinas', 'SP', '19'),
  block('13012-000', 'Avenida Francisco Glicério', 'Centro', 'Campinas', 'SP', '19'),
  block('13026-501', 'Avenida Francisco Glicério', 'Vila Lídia', 'Campinas', 'SP', '19'),
  block(
    '22050-903',
    'Avenida Nossa Senhora de Copacabana',
    'Copacabana',
    'Rio de Janeiro',
    'RJ',
    '21',
  ),
  block(
    '22020-001',
    'Avenida Nossa Senhora de Copacabana',
    'Copacabana',
    'Rio de Janeiro',
    'RJ',
    '21',
  ),
  block(
    '22060-900',
    'Avenida Nossa Senhora de Copacabana',
    'Copacabana',
    'Rio de Janeiro',
    'RJ',
    '21',
  ),
  block('30130-905', 'Avenida Afonso Pena', 'Centro', 'Belo Horizonte', 'MG', '31'),
  block('30130-000', 'Avenida Afonso Pena', 'Centro', 'Belo Horizonte', 'MG', '31'),
  block('30130-012', 'Avenida Afonso Pena', 'Savassi', 'Belo Horizonte', 'MG', '31'),
  block('40393-540', 'Rua 7 de Setembro', 'Capelinha', 'Salvador', 'BA', '71'),
  block('41350-133', 'Rua 7 de Setembro', 'Nova Brasília', 'Salvador', 'BA', '71'),
  block('41225-090', 'Rua 7 de Setembro', 'Mata Escura', 'Salvador', 'BA', '71'),
  block('80020-924', 'Rua XV de Novembro', 'Centro', 'Curitiba', 'PR', '41'),
  block('80045-125', 'Rua XV de Novembro', 'Alto da Rua XV', 'Curitiba', 'PR', '41'),
  block('80060-907', 'Rua XV de Novembro', 'Centro', 'Curitiba', 'PR', '41'),
  block('90020-011', 'Rua dos Andradas', 'Centro Histórico', 'Porto Alegre', 'RS', '51'),
  block('90020-000', 'Rua dos Andradas', 'Centro Histórico', 'Porto Alegre', 'RS', '51'),
  block('90020-959', 'Rua dos Andradas', 'Centro Histórico', 'Porto Alegre', 'RS', '51'),
  block('51021-080', 'Praça Boa Viagem', 'Boa Viagem', 'Recife', 'PE', '81'),
  block('51020-000', 'Avenida Boa Viagem', 'Boa Viagem', 'Recife', 'PE', '81'),
  block('51011-000', 'Avenida Boa Viagem', 'Pina', 'Recife', 'PE', '81'),
  block('60165-120', 'Avenida Beira Mar', 'Meireles', 'Fortaleza', 'CE', '85'),
  block('60060-610', 'Avenida Beira Mar', 'Praia de Iracema', 'Fortaleza', 'CE', '85'),
  block('60165-121', 'Avenida Beira Mar', 'Mucuripe', 'Fortaleza', 'CE', '85'),
];

/** The name of each state in `places`, for lists that do not use the initials. */
export const BRAZIL_STATE_NAMES: Record<string, string> = {
  BA: 'Bahia',
  CE: 'Ceará',
  MG: 'Minas Gerais',
  PE: 'Pernambuco',
  PR: 'Paraná',
  RJ: 'Rio de Janeiro',
  RS: 'Rio Grande do Sul',
  SP: 'São Paulo',
};

export const brazil: CountrySheet = {
  country: 'Brazil',
  names: {
    female: [
      'Maria',
      'Ana',
      'Beatriz',
      'Juliana',
      'Camila',
      'Fernanda',
      'Larissa',
      'Letícia',
      'Mariana',
      'Patrícia',
      'Aline',
      'Gabriela',
    ],
    male: [
      'João',
      'Pedro',
      'Lucas',
      'Gabriel',
      'Rafael',
      'Felipe',
      'Bruno',
      'Carlos',
      'Rodrigo',
      'Thiago',
      'Marcelo',
      'André',
    ],
    last: [
      'Silva',
      'Santos',
      'Oliveira',
      'Souza',
      'Rodrigues',
      'Ferreira',
      'Alves',
      'Pereira',
      'Lima',
      'Gomes',
      'Costa',
      'Ribeiro',
      'Martins',
      'Carvalho',
      'Almeida',
      'Lopes',
      'Barbosa',
      'Araújo',
      'Cardoso',
      'Moreira',
    ],
  },
  companySuffixes: ['Ltda', 'S.A.', 'ME', 'Consultoria'],
  streets: [...new Set(places.map((place) => place.street ?? ''))],
  places,
  maxHouseNumber: 1500,
  nationalId: (rand) => testCpf(rand.integer(1_000_000)),
  phone: {
    reserved: false,
    // No range is reserved for fiction in Brazil (Anatel's numbering plan has none),
    // so a mobile number in the national format may belong to someone.
    source: 'https://www.gov.br/anatel/pt-br/regulado/numeracao',
    generate(rand, place) {
      return `(${place.areaCode}) 9${rand.digits(4)}-${rand.digits(4)}`;
    },
  },
};
