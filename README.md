# 🐾 Alimentador Automático - ESP32

Projeto acadêmico A3 da disciplina de Sistemas Automatizados.

O projeto tem como objetivo desenvolver um sistema automatizado de alimentação para animais, permitindo ao usuário monitorar e controlar um alimentador por meio de uma interface web integrada ao ESP32.

## Tecnologias utilizadas

- HTML5
- CSS3
- JavaScript Vanilla
- API REST
- ESP32
- C++ (firmware do ESP32)

## Funcionalidades

### Dashboard

- Monitoramento da conexão com o ESP32.
- Estado atual do alimentador.
- Horário do ESP32.
- Próxima alimentação programada.
- Última alimentação.
- Status da sincronização NTP.
- Liberação manual de ração.

### Agendamentos

- Cadastro de horários de alimentação.
- Definição da quantidade de ração em gramas.
- Edição de agendamentos.
- Exclusão de agendamentos.
- Ativação e desativação de agendamentos.
- Limite de 10 agendamentos.
- Quantidade entre 5 g e 200 g.

## Arquitetura do sistema

O frontend realiza requisições HTTP diretamente à API disponibilizada pelo ESP32.

Frontend → API REST (ESP32) → Controle do alimentador

Não é necessário um backend externo para a arquitetura proposta.

## Estrutura do projeto

| Arquivo | Responsabilidade |
|---|---|
| index.html | Dashboard principal |
| agendamentos.html | Página de agendamentos |
| style.css | Estilização das páginas |
| script.js | Lógica do dashboard |
| agendamentos.js | Gerenciamento dos agendamentos |
| config.js | Configurações, comunicação com a API e logs |

## Como executar

Clone o repositório:

```bash
git clone https://github.com/LuisFernando437/alimentador-automatico-esp32.git
```

Abra a pasta do projeto no VS Code.

Utilize a extensão Live Server para executar o arquivo index.html.

Não é necessário instalar dependências com npm.

## Modo de simulação

O projeto possui um modo de simulação que permite testar o frontend sem utilizar o ESP32 físico.

No arquivo config.js, mantenha:

```javascript
modoSimulacao: true
```

Os agendamentos simulados são armazenados localmente no navegador.

## Integração com o ESP32 real

1. Conecte o computador e o ESP32 à mesma rede local.
2. Identifique o endereço IP do ESP32.
3. Abra o arquivo config.js.
4. Altere o endereço IP.
5. Desative o modo de simulação.

Exemplo:

```javascript
const CONFIGURACAO_ESP32 = Object.freeze({
    enderecoIpEsp32: "192.168.1.100",
    modoSimulacao: false
});
```

O endereço IP acima é apenas um exemplo e deve ser substituído pelo IP real do dispositivo.

## Endpoints da API

| Método | Endpoint | Responsabilidade |
|---|---|---|
| GET | /api/v1/status | Consultar estado do sistema |
| GET | /api/v1/schedules | Listar agendamentos |
| POST | /api/v1/schedules | Criar agendamento |
| PUT | /api/v1/schedules/{id} | Atualizar agendamento |
| DELETE | /api/v1/schedules/{id} | Excluir agendamento |
| POST | /api/v1/feed | Liberar ração manualmente |
| PUT | /api/v1/calibration | Configurar calibração |

O endpoint de calibração está previsto na configuração, sem interface gráfica dedicada.

## Logs e diagnóstico

As configurações de comunicação estão centralizadas no arquivo config.js.

Para acompanhar os logs detalhados, configure:

```javascript
logsDetalhados: true
```

Pressione F12 no navegador e abra a aba Console.

Os logs auxiliam na identificação de:

- Requisições HTTP.
- Métodos e URLs.
- Dados enviados.
- Respostas da API.
- Códigos HTTP.
- Tempo de resposta.
- Erros de comunicação.
- Timeout.
- Possíveis problemas de CORS.

A resposta HTTP 202 na liberação manual indica que a solicitação foi aceita, não necessariamente que a alimentação foi concluída.

## Status do projeto

- [x] Interface do dashboard
- [x] Página de agendamentos
- [x] Modo de simulação
- [x] Validação dos campos
- [x] Configurações centralizadas
- [x] Logs de diagnóstico
- [x] Testes em simulação
- [ ] Testes de integração com o ESP32 real
- [ ] Validação do funcionamento físico do alimentador

## Projeto acadêmico

A3 - Sistemas Automatizados

Sistema automatizado de alimentação para animais.
