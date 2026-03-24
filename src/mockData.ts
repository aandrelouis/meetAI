/**
 * Mock data for simulating Whisper transcriptions.
 * These are realistic Portuguese meeting transcriptions.
 */

export const MOCK_TRANSCRIPTION_SEGMENTS = [
    [
        { start: 0.0, end: 4.2, text: 'Bom, vamos começar a reunião de sprint review. Obrigado por estarem aqui.' },
        { start: 4.5, end: 9.1, text: 'Na sprint passada nós tínhamos como objetivo principal finalizar o módulo de autenticação.' },
        { start: 9.4, end: 14.8, text: 'O status atual é que estamos com 80% concluído. A parte de login e cadastro está funcionando.' },
        { start: 15.2, end: 20.5, text: 'Porém encontramos um bloqueio na integração com o serviço de e-mail para recuperação de senha.' },
        { start: 21.0, end: 26.3, text: 'O time de design apresentou os novos wireframes do painel administrativo na quarta-feira.' },
        { start: 26.8, end: 31.5, text: 'Foram aprovados com algumas alterações menores que já estão sendo aplicadas.' },
        { start: 32.0, end: 37.2, text: 'A próxima fase vai incluir testes de usabilidade com cinco usuários reais da base.' },
        { start: 37.8, end: 42.5, text: 'Sobre o cronograma, conseguimos antecipar a entrega final em uma semana.' },
        { start: 43.0, end: 48.1, text: 'Isso porque as tarefas críticas do caminho estão evoluindo melhor que o previsto.' },
        { start: 48.5, end: 53.0, text: 'Alguém tem alguma dúvida ou comentário sobre o que foi apresentado? Vamos para os próximos passos.' },
    ],
    [
        { start: 0.0, end: 5.0, text: 'Pessoal, reunião de alinhamento sobre a estratégia de lançamento do produto.' },
        { start: 5.3, end: 10.8, text: 'O marketing preparou o plano de comunicação para as próximas quatro semanas.' },
        { start: 11.2, end: 16.5, text: 'Vamos ter campanhas em redes sociais, blog posts e parcerias com três influenciadores.' },
        { start: 17.0, end: 22.3, text: 'A equipe técnica confirmou que o ambiente de produção suporta o volume esperado.' },
        { start: 22.8, end: 28.0, text: 'Fizemos testes de carga com dez mil conexões simultâneas e tudo ficou dentro do limite.' },
        { start: 28.5, end: 33.5, text: 'Foi definido um plano de contingência caso a demanda ultrapasse as projeções.' },
        { start: 34.0, end: 39.2, text: 'O CEO reforçou que a qualidade do produto é prioridade absoluta neste momento.' },
        { start: 39.8, end: 44.5, text: 'Ele pediu uma revisão final de UX e performance antes do go-live.' },
        { start: 45.0, end: 50.0, text: 'A data de lançamento está confirmada para dia quinze do próximo mês.' },
    ],
    [
        { start: 0.0, end: 5.5, text: 'Vamos para a retrospectiva do trimestre. Foco em melhorias de processo.' },
        { start: 6.0, end: 11.2, text: 'Primeiro ponto positivo: conseguimos reduzir o tempo de deploy em trinta por cento.' },
        { start: 11.8, end: 17.0, text: 'Isso graças à automação do pipeline de CI/CD que implementamos em outubro.' },
        { start: 17.5, end: 22.8, text: 'Segundo ponto: a cobertura de testes subiu de sessenta para oitenta e dois por cento.' },
        { start: 23.2, end: 28.5, text: 'Como ponto de atenção, as dailies estão se estendendo demais. Precisamos de um formato mais objetivo.' },
        { start: 29.0, end: 34.2, text: 'A documentação técnica também está desatualizada. Vários módulos mudaram sem atualizar os docs.' },
        { start: 34.8, end: 40.0, text: 'Proposta: adotar uma nova ferramenta de gestão de projetos a partir do próximo sprint.' },
        { start: 40.5, end: 45.5, text: 'Vamos avaliar o Linear e o Shortcut como opções. Alguém já usou algum deles?' },
    ],
    [
        { start: 0.0, end: 5.8, text: 'Hoje vamos discutir a arquitetura do novo microserviço de notificações.' },
        { start: 6.2, end: 12.0, text: 'Avaliamos três abordagens: webhooks tradicionais, polling e Server-Sent Events.' },
        { start: 12.5, end: 18.2, text: 'Após análise de prós e contras, a equipe decidiu pelo SSE. Menor complexidade e boa performance.' },
        { start: 18.8, end: 24.0, text: 'A migração dos dados legados vai levar cerca de duas semanas no cenário otimista.' },
        { start: 24.5, end: 30.0, text: 'O time de QA solicitou um ambiente dedicado para testes de carga do novo serviço.' },
        { start: 30.5, end: 35.8, text: 'Precisamos provisionar isso até sexta-feira para não atrasar o cronograma.' },
        { start: 36.2, end: 41.5, text: 'Próxima reunião será na terça para revisar o protótipo funcional do SSE.' },
        { start: 42.0, end: 46.0, text: 'Cada um pode trazer sugestões de bibliotecas e ferramentas para implementação.' },
    ],
];

export const MOCK_SUMMARIES = [
    `A reunião abordou os principais avanços do sprint atual. A equipe discutiu a implementação do módulo de autenticação, que está 80% concluída. Foram identificados alguns bloqueios relacionados à integração com o serviço de e-mail.\n\nO time de design apresentou os novos wireframes para o painel administrativo, que foram aprovados com pequenas alterações. A próxima fase incluirá testes de usabilidade com usuários reais.\n\nFicou acordado que a entrega final será antecipada em uma semana, considerando o bom progresso das tarefas críticas.`,

    `Reunião de alinhamento sobre a estratégia de lançamento do produto. O marketing apresentou o plano de comunicação para as próximas 4 semanas, incluindo campanhas em redes sociais e parcerias com influenciadores.\n\nA equipe técnica confirmou que o ambiente de produção está preparado para suportar o volume esperado de acessos. Foi definido um plano de contingência para cenários de alta demanda.\n\nO CEO reforçou a importância de manter a qualidade do produto e solicitou uma revisão final antes do go-live.`,

    `Retrospectiva do trimestre com foco em melhorias de processo. A equipe identificou que as daily meetings estão se estendendo além do necessário e propôs um formato mais objetivo.\n\nForam destacados os sucessos: redução de 30% no tempo de deploy e melhoria na cobertura de testes. Como pontos de atenção, a documentação técnica ainda precisa ser atualizada.\n\nDecidiu-se adotar uma nova ferramenta de gestão de projetos a partir do próximo sprint para melhorar a visibilidade das tarefas.`,

    `Discussão sobre a arquitetura do novo microserviço de notificações. A equipe avaliou três abordagens: webhooks, polling e Server-Sent Events. Após análise de prós e contras, SSE foi escolhido.\n\nFoi debatida a estratégia de migração dos dados legados, com estimativa de 2 semanas para o processo completo. O time de QA solicitou um ambiente dedicado para testes de carga.\n\nPróxima reunião agendada para revisar o protótipo funcional.`,
];

export const MOCK_KEY_POINTS = [
    ['Módulo de autenticação 80% concluído', 'Wireframes do painel aprovados', 'Entrega antecipada em 1 semana', 'Bloqueio na integração com serviço de e-mail'],
    ['Plano de comunicação definido para 4 semanas', 'Ambiente de produção preparado', 'Plano de contingência criado', 'Revisão final antes do go-live'],
    ['Dailies precisam ser mais objetivas', 'Deploy 30% mais rápido', 'Cobertura de testes melhorou', 'Documentação técnica desatualizada'],
    ['SSE escolhido para notificações', 'Migração de dados levará 2 semanas', 'Ambiente dedicado para testes de carga', 'Protótipo funcional na próxima reunião'],
];

export const MOCK_NEXT_STEPS = [
    [
        { text: 'Finalizar integração com serviço de e-mail', done: false },
        { text: 'Aplicar ajustes nos wireframes', done: true },
        { text: 'Preparar demo para stakeholders', done: false },
    ],
    [
        { text: 'Enviar briefing para influenciadores', done: false },
        { text: 'Configurar monitoramento de produção', done: true },
        { text: 'Agendar revisão final com CEO', done: false },
    ],
    [
        { text: 'Implementar novo formato de daily', done: false },
        { text: 'Atualizar documentação técnica', done: false },
        { text: 'Avaliar ferramentas de gestão de projetos', done: true },
    ],
    [
        { text: 'Desenvolver protótipo de SSE', done: false },
        { text: 'Planejar migração de dados', done: false },
        { text: 'Configurar ambiente de testes de carga', done: false },
    ],
];

export const MOCK_TITLES = [
    'Sprint Review - Sprint 14',
    'Alinhamento de Lançamento',
    'Retrospectiva Q4 2025',
    'Arquitetura - Microserviço Notificações',
];
