type Choice = {
  id: string;
  title: string;
  options: readonly string[];
  required?: boolean;
  multiple?: boolean;
  limit?: number;
};

type Question = Choice | {
  id: string;
  title: string;
  field: 'email' | 'location' | 'textarea';
  required?: boolean;
};

export const states = [
  'Acre', 'Alagoas', 'Amapá', 'Amazonas', 'Bahia', 'Ceará', 'Distrito Federal',
  'Espírito Santo', 'Goiás', 'Maranhão', 'Mato Grosso', 'Mato Grosso do Sul',
  'Minas Gerais', 'Pará', 'Paraíba', 'Paraná', 'Pernambuco', 'Piauí',
  'Rio de Janeiro', 'Rio Grande do Norte', 'Rio Grande do Sul', 'Rondônia',
  'Roraima', 'Santa Catarina', 'São Paulo', 'Sergipe', 'Tocantins', 'Moro fora do Brasil',
];

const ageOptions = ['Menos de 18', '18 a 24', '25 a 29', '30 a 39', '40 a 49', '50 ou mais'];

export const surveySteps: { title: string; questions: Question[] }[] = [
  {
    title: 'Sobre você',
    questions: [
      { id: 'email', title: 'Qual é o seu e-mail?', field: 'email', required: true },
      { id: 'age', title: 'Quantos anos você tem?', options: ageOptions, required: true },
      { id: 'location', title: 'De onde você é?', field: 'location' },
    ],
  },
  {
    title: 'Sua vida literária',
    questions: [
      { id: 'books', title: 'Quantos livros você costuma ler por mês?', options: ['Menos de 1', '1 a 2', '3 a 5', '6 a 10', 'Mais de 10'], required: true },
      { id: 'formats', title: 'Quais formatos você costuma utilizar para ler?', options: ['Livro físico', 'E-book', 'Audiobook'], multiple: true },
      { id: 'languages', title: 'Em quais idiomas você costuma ler?', options: ['Português', 'Inglês', 'Espanhol', 'Outros'], multiple: true },
      { id: 'genres', title: 'Quais são seus gêneros literários favoritos?', options: ['Romance contemporâneo', 'Comédia romântica', 'Fantasia e romantasia', 'Suspense e mistério', 'Terror', 'Ficção científica e distopia', 'Drama', 'Romance de época', 'Dark romance', 'Não ficção', 'Outros'], multiple: true, required: true, limit: 3 },
      { id: 'tropes', title: 'Quais são suas tropes favoritas?', options: ['De inimigas a amantes', 'De amigas a amantes', 'Segunda chance', 'Namoro falso', 'Diferença de idade', 'Romance lento', 'Amor proibido', 'Romance no trabalho', 'Maternidade', 'Sentimentos secretos', 'Colegas de apartamento/quarto', 'Relacionamentos mal resolvidos', 'Opostos se atraem', 'Outros'], multiple: true, required: true, limit: 5 },
    ],
  },
  {
    title: 'Como você escolhe suas leituras',
    questions: [
      { id: 'kindle', title: 'Você assina o Kindle Unlimited?', options: ['Sim', 'Não', 'Assino ocasionalmente'] },
      { id: 'influences', title: 'O que mais faz você querer ler um livro?', options: ['Sinopse', 'Capa', 'Tropes', 'Preço e promoções', 'Indicações e resenhas', 'Trechos do livro', 'Disponibilidade no Kindle Unlimited', 'Autora', 'Popularidade nas redes sociais'], multiple: true, required: true, limit: 3 },
      { id: 'spending', title: 'Quanto você costuma gastar com livros por mês?', options: ['Não costumo comprar', 'Até R$ 50', 'De R$ 51 a R$ 100', 'De R$ 101 a R$ 200', 'Mais de R$ 200', 'Prefiro não responder'] },
    ],
  },
  {
    title: 'Você e o Lendo Sáficos',
    questions: [
      { id: 'channels', title: 'Por onde você acompanha o LS?', options: ['Instagram', 'X (Twitter)', 'TikTok', 'WhatsApp', 'Blog'], multiple: true, required: true },
      { id: 'content', title: 'Que conteúdos você mais gostaria de ver por aqui?', options: ['Indicações de livros por tropes', 'Indicações de livros por gênero', 'Lançamentos literários', 'Promoções e ofertas', 'Resenhas e opiniões', 'Listas temáticas', 'Memes e humor', 'Notícias do universo literário', 'Entrevistas com autoras', 'Trechos de livros', 'Filmes e séries sáficas', 'Outros'], multiple: true, required: true, limit: 5 },
      { id: 'referral', title: 'Você já comprou ou leu algum livro por indicação do LS?', options: ['Sim, várias vezes!', 'Sim, algumas vezes', 'Sim, uma vez', 'Ainda não'], required: true },
      { id: 'projects', title: 'De quais projetos você gostaria de participar em 2027?', options: ['Leituras coletivas online', 'Clube do livro presencial', 'Maratonas literárias', 'Encontros com autoras', 'Comunidades de leitura', 'Desafios literários', 'Outros'], multiple: true },
      { id: 'suggestion', title: 'Tem alguma sugestão, pedido ou ideia para o Lendo Sáficos em 2027?', field: 'textarea' },
    ],
  },
];

export const choiceQuestions = surveySteps.flatMap(step => step.questions)
  .filter((question): question is Choice => 'options' in question);
export const ageRanges = ageOptions;
export const otherOption = 'Outros';
export const surveyPath = '/pesquisa-2027';
export const surveyHost = 'formulario.lendosaficos.com.br';
export const surveyUrl = 'https://' + surveyHost + surveyPath;
export const surveyTitle = 'Pesquisa de público 2027 | Lendo Sáficos';
export const surveyDescription = 'Conte como você lê e ajude a planejar o Lendo Sáficos para 2027.';
export const emailPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i;
