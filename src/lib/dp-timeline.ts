export interface TimelineWork {
  anoDpBr: number;
  anoFalecimento: number;
  autor: string;
  tituloPt: string;
  tituloOriginal: string;
  idioma: string;
  mencao: string;
  destaque?: boolean;
  nota: string;
}

export const DP_COUNTDOWN_TARGET_ISO = '2027-01-01T00:00:00-03:00';

/**
 * Fila curada de obras de referência que entram em Domínio Público no Brasil
 * entre 2027 e 2036 segundo a Lei nº 9.610/98, art. 41 (ano_falecimento + 71).
 */
export const DP_TIMELINE_WORKS: TimelineWork[] = [
  {
    anoDpBr: 2027,
    anoFalecimento: 1956,
    autor: 'Julien Benda',
    tituloPt: 'A Traição dos Intelectuais',
    tituloOriginal: 'La Trahison des clercs',
    idioma: 'Francês',
    mencao: 'COF / O Jardim das Aflições',
    destaque: true,
    nota: 'Crítica clássica à submissão dos intelectuais às paixões políticas e ideológicas do século XX.',
  },
  {
    anoDpBr: 2027,
    anoFalecimento: 1956,
    autor: 'Ernst Robert Curtius',
    tituloPt: 'Literatura Europeia e Idade Média Latina',
    tituloOriginal: 'Europäische Literatur und lateinisches Mittelalter',
    idioma: 'Alemão',
    mencao: 'COF / Seminários de Filosofia',
    destaque: true,
    nota: 'Monumento da filologia ocidental sobre a continuidade dos topoi clássicos na formação da cultura europeia.',
  },
  {
    anoDpBr: 2027,
    anoFalecimento: 1956,
    autor: 'Giovanni Papini',
    tituloPt: 'Gog',
    tituloOriginal: 'Gog',
    idioma: 'Italiano',
    mencao: 'COF / True OutSpeak',
    nota: 'Sátira filosófica das vanguardas modernas e das utopias intelectuais do entreguerras.',
  },
  {
    anoDpBr: 2028,
    anoFalecimento: 1957,
    autor: 'Wyndham Lewis',
    tituloPt: 'O Tempo e o Homem Ocidental',
    tituloOriginal: 'Time and Western Man',
    idioma: 'Inglês',
    mencao: 'COF',
    nota: 'Análise crítica da filosofia do fluxo temporal e de seus efeitos na literatura e nas artes modernas.',
  },
  {
    anoDpBr: 2028,
    anoFalecimento: 1957,
    autor: 'José Lins do Rego',
    tituloPt: 'Fogo Morto',
    tituloOriginal: 'Fogo Morto',
    idioma: 'Português',
    mencao: 'COF / Literatura Brasileira',
    nota: 'Clássico do romance brasileiro sobre decadência patriarcal, memória e tragédia pessoal.',
  },
  {
    anoDpBr: 2029,
    anoFalecimento: 1958,
    autor: 'G. E. Moore',
    tituloPt: 'Principia Ethica',
    tituloOriginal: 'Principia Ethica',
    idioma: 'Inglês',
    mencao: 'COF',
    nota: 'Marco da ética analítica e da discussão sobre a chamada falácia naturalista.',
  },
  {
    anoDpBr: 2030,
    anoFalecimento: 1959,
    autor: 'Alfred Schutz',
    tituloPt: 'A Fenomenologia do Mundo Social',
    tituloOriginal: 'Der sinnhafte Aufbau der sozialen Welt',
    idioma: 'Alemão',
    mencao: 'COF',
    nota: 'Ponte entre a fenomenologia husserliana e a sociologia compreensiva da ação cotidiana.',
  },
  {
    anoDpBr: 2031,
    anoFalecimento: 1960,
    autor: 'Albert Camus',
    tituloPt: 'O Homem Revoltado',
    tituloOriginal: 'L’Homme révolté',
    idioma: 'Francês',
    mencao: 'COF / True OutSpeak',
    nota: 'Exame filosófico da revolta metafísica e de sua degeneração em terror revolucionário.',
  },
  {
    anoDpBr: 2032,
    anoFalecimento: 1961,
    autor: 'Werner Jaeger',
    tituloPt: 'Paideia: A Formação do Homem Grego',
    tituloOriginal: 'Paideia: Die Formung des griechischen Menschen',
    idioma: 'Alemão',
    mencao: 'COF / O Jardim das Aflições',
    nota: 'Síntese indispensável sobre a educação clássica, a filosofia e a literatura da Grécia antiga.',
  },
  {
    anoDpBr: 2032,
    anoFalecimento: 1961,
    autor: 'Maurice Merleau-Ponty',
    tituloPt: 'Fenomenologia da Percepção',
    tituloOriginal: 'Phénoménologie de la perception',
    idioma: 'Francês',
    mencao: 'COF',
    nota: 'Investigação fenomenológica do corpo vivido, da percepção sensível e da presença no mundo.',
  },
  {
    anoDpBr: 2033,
    anoFalecimento: 1962,
    autor: 'Gaston Bachelard',
    tituloPt: 'A Poética do Espaço',
    tituloOriginal: 'La Poétique de l’espace',
    idioma: 'Francês',
    mencao: 'COF',
    nota: 'Estudo sobre imaginação simbólica, memória afetiva e simbolismo arquitetônico na literatura.',
  },
  {
    anoDpBr: 2033,
    anoFalecimento: 1962,
    autor: 'William Faulkner',
    tituloPt: 'O Som e a Fúria',
    tituloOriginal: 'The Sound and the Fury',
    idioma: 'Inglês',
    mencao: 'COF / Literatura',
    nota: 'Obra-prima da narrativa moderna sobre consciência, culpa e dissolução familiar.',
  },
  {
    anoDpBr: 2034,
    anoFalecimento: 1963,
    autor: 'C. S. Lewis',
    tituloPt: 'A Abolição do Homem',
    tituloOriginal: 'The Abolition of Man',
    idioma: 'Inglês',
    mencao: 'COF / True OutSpeak',
    nota: 'Defesa da lei natural (o Tao) frente ao subjetivismo educacional e à engenharia social.',
  },
  {
    anoDpBr: 2034,
    anoFalecimento: 1963,
    autor: 'Aldous Huxley',
    tituloPt: 'A Filosofia Perene',
    tituloOriginal: 'The Perennial Philosophy',
    idioma: 'Inglês',
    mencao: 'COF',
    nota: 'Antologia comentada das convergências metafísicas entre tradições contemplativas.',
  },
  {
    anoDpBr: 2035,
    anoFalecimento: 1964,
    autor: 'Alexandre Koyré',
    tituloPt: 'Do Mundo Fechado ao Universo Infinito',
    tituloOriginal: 'From the Closed World to the Infinite Universe',
    idioma: 'Francês',
    mencao: 'COF / O Jardim das Aflições',
    nota: 'História das ideias científicas e metafísicas na transição do cosmos medieval para a modernidade.',
  },
  {
    anoDpBr: 2035,
    anoFalecimento: 1964,
    autor: 'Flannery O’Connor',
    tituloPt: 'Mistério e Maneiras',
    tituloOriginal: 'Mystery and Manners',
    idioma: 'Inglês',
    mencao: 'COF / Literatura',
    nota: 'Ensaios sobre o ofício literário, o símbolo concreto e a imaginação moral na ficção.',
  },
  {
    anoDpBr: 2036,
    anoFalecimento: 1965,
    autor: 'T. S. Eliot',
    tituloPt: 'Notas para uma Definição de Cultura',
    tituloOriginal: 'Notes Towards the Definition of Culture',
    idioma: 'Inglês',
    mencao: 'COF / O Jardim das Aflições',
    nota: 'Reflexão sobre a unidade entre cultura, religião, tradição regional e transmissão histórica.',
  },
  {
    anoDpBr: 2036,
    anoFalecimento: 1965,
    autor: 'Martin Buber',
    tituloPt: 'Eu e Tu',
    tituloOriginal: 'Ich und Du',
    idioma: 'Alemão',
    mencao: 'COF',
    nota: 'Clássico da filosofia do diálogo e da distinção entre relação pessoal e objetificação.',
  },
];

export function getTimelineYears(): number[] {
  return Array.from(new Set(DP_TIMELINE_WORKS.map((w) => w.anoDpBr))).sort((a, b) => a - b);
}

export function getFeatured2027Works(): TimelineWork[] {
  return DP_TIMELINE_WORKS.filter((w) => w.anoDpBr === 2027 && w.destaque);
}
