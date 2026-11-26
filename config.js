/**
 * CONFIGURAÇÃO PARA TESTES COM O ESP32 REAL
 * 1. Altere `enderecoIpEsp32` para o IP exibido pelo ESP32 na rede local.
 * 2. Altere `modoSimulacao` para `false`.
 * 3. Abra o DevTools (F12) e acompanhe a guia Console.
 */
const CONFIGURACAO_ESP32 = Object.freeze({
    enderecoIpEsp32: "192.168.1.100",
    modoSimulacao: true
});

/** Configurações compartilhadas por todas as páginas do frontend. */
const APP_CONFIG = Object.freeze({
    ...CONFIGURACAO_ESP32,
    apiBaseUrl: `http://${CONFIGURACAO_ESP32.enderecoIpEsp32}`,
    timeoutMs: 10_000,
    intervaloStatusMs: 6_000,
    limiteAgendamentos: 10,
   logsDetalhados: true,
    chaveAgendamentosSimulados: "petFeederSchedules"
});

/** Endpoints definidos pelo responsável pela API do ESP32. */
const API_ENDPOINTS = Object.freeze({
    status: "/api/v1/status",
    agendamentos: "/api/v1/schedules",
    agendamentoPorId(id) {
        return `/api/v1/schedules/${encodeURIComponent(id)}`;
    },
    alimentar: "/api/v1/feed",
    calibracao: "/api/v1/calibration"
});

const LIMITES = Object.freeze({
    gramasMinimas: 5,
    gramasMaximas: 200,
    tamanhoMaximoNome: 30
});

const MENSAGENS_ERRO_API = Object.freeze({
    INVALID_PAYLOAD: "Os dados enviados são inválidos.",
    INVALID_TIME_FORMAT: "Informe o horário no formato HH:MM.",
    INVALID_GRAMS_AMOUNT: `A quantidade deve ser um número inteiro entre ${LIMITES.gramasMinimas} g e ${LIMITES.gramasMaximas} g.`,
    SCHEDULE_LIMIT_REACHED: `O limite de ${APP_CONFIG.limiteAgendamentos} agendamentos foi atingido.`,
    SCHEDULE_NOT_FOUND: "O agendamento não foi encontrado no ESP32.",
    DISPENSER_BUSY: "O alimentador já está liberando uma porção. Aguarde.",
    TIME_NOT_SYNCED: "O relógio do ESP32 ainda não foi sincronizado."
});

const CORES_LOG = Object.freeze({
    configuracao: "color: #8ab4f8; font-weight: bold",
    requisicao: "color: #f4c430; font-weight: bold",
    simulacao: "color: #c58af9; font-weight: bold",
    sucesso: "color: #52d273; font-weight: bold",
    aviso: "color: #ffb74d; font-weight: bold",
    erro: "color: #ff6b6b; font-weight: bold"
});

class ErroApi extends Error {
    constructor(codigo, mensagem, statusHttp = 0, detalhes = null) {
        super(mensagem);
        this.name = "ErroApi";
        this.codigo = codigo;
        this.statusHttp = statusHttp;
        this.detalhes = detalhes;
    }
}

/** Exibe no console os dados disponíveis de cada comunicação. */
function registrarComunicacao({
    nivel,
    titulo,
    metodo,
    url,
    dadosEnviados,
    statusHttp,
    resposta,
    tempoMs,
    erro,
    consultaStatus = false
}) {
    if (consultaStatus && nivel === "sucesso" && !APP_CONFIG.logsDetalhados) {
        return;
    }

    const dataHora = new Date().toLocaleString("pt-BR");
    const estilo = CORES_LOG[nivel] || CORES_LOG.requisicao;
    const metodoConsole = nivel === "erro"
        ? "error"
        : nivel === "aviso"
            ? "warn"
            : nivel === "sucesso"
                ? "info"
                : "log";

    console.groupCollapsed(`%c${titulo} — ${dataHora}`, estilo);
    console[metodoConsole]("Data e horário:", dataHora);

    if (metodo) {
        console[metodoConsole]("Método HTTP:", metodo);
    }

    if (url) {
        console[metodoConsole]("URL completa:", url);
    }

    if (dadosEnviados !== undefined) {
        console[metodoConsole]("Dados enviados:", dadosEnviados);
    }

    if (statusHttp !== undefined) {
        console[metodoConsole]("Código HTTP:", statusHttp);
    }

    if (resposta !== undefined) {
        console[metodoConsole]("Resposta recebida:", resposta);
    }

    if (tempoMs !== undefined) {
        console[metodoConsole]("Tempo de resposta:", `${tempoMs} ms`);
    }

    if (erro) {
        console.error("Detalhes do erro:", erro);
    }

    console.groupEnd();
}

/** Registra ações locais sem confundi-las com respostas reais do ESP32. */
function registrarSimulacao(acao, dados) {
    registrarComunicacao({
        nivel: "simulacao",
        titulo: `[SIMULAÇÃO] ${acao}`,
        dadosEnviados: dados
    });
}

async function converterRespostaParaJson(resposta) {
    const texto = await resposta.text();

    if (!texto) {
        return null;
    }

    try {
        return JSON.parse(texto);
    } catch (erro) {
        throw new ErroApi(
            "INVALID_RESPONSE",
            "O ESP32 retornou uma resposta JSON inválida.",
            resposta.status,
            { respostaBruta: texto, causa: erro.message }
        );
    }
}

function obterMensagemDeSucesso(metodo, endpoint, statusHttp) {
    if (metodo === "POST" && endpoint === API_ENDPOINTS.alimentar) {
        return statusHttp === 202
            ? "[SUCESSO] Comando de alimentação aceito pelo ESP32."
            : "[SUCESSO] Resposta recebida para o comando de alimentação.";
    }

    if (metodo === "POST" && endpoint === API_ENDPOINTS.agendamentos) {
        return "[SUCESSO] Agendamento cadastrado.";
    }

    if (metodo === "PUT" && endpoint.startsWith(API_ENDPOINTS.agendamentos)) {
        return "[SUCESSO] Agendamento atualizado.";
    }

    if (metodo === "DELETE" && endpoint.startsWith(API_ENDPOINTS.agendamentos)) {
        return "[SUCESSO] Agendamento excluído.";
    }

    return "[SUCESSO] Comunicação com ESP32 estabelecida.";
}

function obterMensagemDeFalha(metodo, endpoint) {
    if (metodo === "POST" && endpoint === API_ENDPOINTS.agendamentos) {
        return "[ERRO] Falha ao cadastrar agendamento.";
    }

    if (metodo === "PUT" && endpoint.startsWith(API_ENDPOINTS.agendamentos)) {
        return "[ERRO] Falha ao atualizar agendamento.";
    }

    if (metodo === "DELETE" && endpoint.startsWith(API_ENDPOINTS.agendamentos)) {
        return "[ERRO] Falha ao excluir agendamento.";
    }

    return "[ERRO] Não foi possível comunicar com o ESP32.";
}

/**
 * Cliente HTTP único da aplicação. Requisições que alteram estado não são
 * repetidas automaticamente, evitando cadastros ou porções duplicadas.
 */
async function requisicaoApi(endpoint, opcoes = {}) {
    const metodo = (opcoes.method || "GET").toUpperCase();
    const url = `${APP_CONFIG.apiBaseUrl}${endpoint}`;
    const controlador = new AbortController();
    const inicio = performance.now();
    const consultaStatus = metodo === "GET" && endpoint === API_ENDPOINTS.status;
    let dadosEnviados;

    if (opcoes.body) {
        try {
            dadosEnviados = JSON.parse(opcoes.body);
        } catch {
            dadosEnviados = opcoes.body;
        }
    }

    if (!consultaStatus || APP_CONFIG.logsDetalhados) {
        registrarComunicacao({
            nivel: "requisicao",
            titulo: `[REQUISIÇÃO] ${metodo} ${endpoint}`,
            metodo,
            url,
            dadosEnviados
        });
    }

    const temporizador = setTimeout(
        () => controlador.abort(),
        APP_CONFIG.timeoutMs
    );

    try {
        const cabecalhos = opcoes.body
            ? { "Content-Type": "application/json", ...opcoes.headers }
            : opcoes.headers;

        const respostaHttp = await fetch(url, {
            ...opcoes,
            headers: cabecalhos,
            signal: controlador.signal
        });
        const dadosRecebidos = await converterRespostaParaJson(respostaHttp);
        const tempoMs = Math.round(performance.now() - inicio);

        if (!respostaHttp.ok) {
            const codigo = dadosRecebidos?.error?.code || "HTTP_ERROR";
            const mensagem = MENSAGENS_ERRO_API[codigo]
                || dadosRecebidos?.error?.message
                || `Erro de comunicação (HTTP ${respostaHttp.status}).`;

            throw new ErroApi(
                codigo,
                mensagem,
                respostaHttp.status,
                dadosRecebidos
            );
        }

        registrarComunicacao({
            nivel: "sucesso",
            titulo: obterMensagemDeSucesso(metodo, endpoint, respostaHttp.status),
            metodo,
            url,
            dadosEnviados,
            statusHttp: respostaHttp.status,
            resposta: dadosRecebidos,
            tempoMs,
            consultaStatus
        });

        return dadosRecebidos;
    } catch (erroOriginal) {
        const tempoMs = Math.round(performance.now() - inicio);
        let erro = erroOriginal;

        if (erroOriginal.name === "AbortError") {
            erro = new ErroApi(
                "TIMEOUT",
                "O ESP32 demorou para responder. Tente novamente.",
                0,
                erroOriginal
            );
        } else if (!(erroOriginal instanceof ErroApi)) {
            erro = new ErroApi(
                "NETWORK_ERROR",
                "Não foi possível comunicar com o ESP32.",
                0,
                erroOriginal
            );
        }

        const titulo = erro.codigo === "TIMEOUT"
            ? "[ERRO] Tempo limite da requisição excedido."
            : erro.codigo === "INVALID_RESPONSE"
                ? "[ERRO] Resposta JSON inválida."
                : obterMensagemDeFalha(metodo, endpoint);

        registrarComunicacao({
            nivel: "erro",
            titulo,
            metodo,
            url,
            dadosEnviados,
            statusHttp: erro.statusHttp,
            resposta: erro.detalhes,
            tempoMs,
            erro
        });

        if (erro.codigo === "NETWORK_ERROR") {
            registrarComunicacao({
                nivel: "aviso",
                titulo: "[AVISO] Possível problema de rede ou CORS.",
                metodo,
                url,
                erro: erro.detalhes
            });
        }

        throw erro;
    } finally {
        clearTimeout(temporizador);
    }
}

function mensagemDoErro(erro, mensagemPadrao) {
    return erro instanceof ErroApi ? erro.message : mensagemPadrao;
}

function exibirAvisoDeModo() {
    const aviso = document.getElementById("avisoModo");

    if (!aviso || !APP_CONFIG.modoSimulacao) {
        return;
    }

    aviso.hidden = false;
    aviso.textContent = "Modo simulação ativo — os dados são salvos somente neste navegador.";
}

/** Armazenamento utilizado exclusivamente no modo de simulação. */
const armazenamentoSimulado = {
    listarAgendamentos() {
        try {
            const texto = localStorage.getItem(
                APP_CONFIG.chaveAgendamentosSimulados
            );
            const dados = JSON.parse(texto || "[]");

            return Array.isArray(dados) ? dados : [];
        } catch (erro) {
            registrarComunicacao({
                nivel: "aviso",
                titulo: "[AVISO] Dados simulados inválidos no navegador.",
                erro
            });
            return [];
        }
    },

    salvarAgendamentos(agendamentos) {
        localStorage.setItem(
            APP_CONFIG.chaveAgendamentosSimulados,
            JSON.stringify(agendamentos)
        );
    },

    gerarProximoId() {
        const ids = this.listarAgendamentos().map(
            (agendamento) => Number(agendamento.id) || 0
        );

        return Math.max(0, ...ids) + 1;
    }
};

if (APP_CONFIG.modoSimulacao) {
    console.info(
        "%c[CONFIGURAÇÃO] Modo de simulação ativado.",
        CORES_LOG.configuracao
    );
} else {
    console.info(
        "%c[CONFIGURAÇÃO] Endereço do ESP32 configurado:",
        CORES_LOG.configuracao,
        APP_CONFIG.apiBaseUrl
    );
}
