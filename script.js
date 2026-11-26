const elementosDashboard = {
    conexao: document.getElementById("conexao"),
    estado: document.getElementById("estado"),
    horario: document.getElementById("horaAtual"),
    proximaAlimentacao: document.getElementById("proximaAlimentacao"),
    ultimaAlimentacao: document.getElementById("ultimaAlimentacao"),
    ntp: document.getElementById("ntp"),
    quantidadeManual: document.getElementById("quantidadeManual"),
    botaoLiberar: document.getElementById("botaoLiberar"),
    botaoAtualizarStatus: document.getElementById("botaoAtualizarStatus"),
    mensagem: document.getElementById("mensagem")
};

const textoLimiteRacao = document.getElementById("textoLimiteRacao");

const estadoDashboard = {
    consultaEmAndamento: false,
    liberacaoEmAndamento: false,
    aguardandoConfirmacaoAposFalha: false
};

const simuladorDashboard = {
    ocupadoAte: 0,
    ultimaAlimentacao: null,

    buscarProximoAgendamento() {
        const agora = new Date();
        const minutosAtuais = agora.getHours() * 60 + agora.getMinutes();

        const calcularDistancia = (horario) => {
            const [horas, minutos] = horario.split(":").map(Number);
            const minutosDoHorario = horas * 60 + minutos;

            return minutosDoHorario >= minutosAtuais
                ? minutosDoHorario - minutosAtuais
                : minutosDoHorario - minutosAtuais + 24 * 60;
        };

        return armazenamentoSimulado
            .listarAgendamentos()
            .filter((agendamento) => agendamento.enabled)
            .sort(
                (primeiro, segundo) =>
                    calcularDistancia(primeiro.time)
                    - calcularDistancia(segundo.time)
            )[0] || null;
    },

    consultarStatus() {
        return {
            device: {
                status: Date.now() < this.ocupadoAte ? "DISPENSING" : "IDLE",
                currentTime: new Date().toISOString(),
                ntpSynced: true,
                wifiRssi: -58,
                uptimeSeconds: Math.floor(performance.now() / 1000)
            },
            nextSchedule: this.buscarProximoAgendamento(),
            lastFeed: this.ultimaAlimentacao
        };
    },

    iniciarAlimentacao(gramas) {
        const duracaoMs = Math.max(500, Math.round((gramas / 35) * 1000));
        this.ocupadoAte = Date.now() + duracaoMs;
        this.ultimaAlimentacao = {
            timestamp: new Date().toISOString(),
            grams: gramas,
            trigger: "MANUAL"
        };

        return {
            status: "DISPENSING",
            grams: gramas,
            estimatedDurationMs: duracaoMs,
            message: "Despejo iniciado com sucesso."
        };
    }
};

function formatarData(dataIso) {
    if (!dataIso) {
        return "--";
    }

    const data = new Date(dataIso);
    return Number.isNaN(data.getTime())
        ? "--"
        : data.toLocaleString("pt-BR");
}

function alterarMensagem(texto, tipo = "") {
    elementosDashboard.mensagem.textContent = texto;
    elementosDashboard.mensagem.className = `mensagem ${tipo}`.trim();
}

function atualizarDashboard(dados) {
    const { device, nextSchedule, lastFeed } = dados;
    const estaOcupado = device.status === "DISPENSING";

    // Após uma falha no POST /feed, somente um status IDLE confirmado
    // permite uma nova tentativa. Isso evita liberar duas porções.
    if (
        estadoDashboard.aguardandoConfirmacaoAposFalha
        && device.status === "IDLE"
    ) {
        estadoDashboard.aguardandoConfirmacaoAposFalha = false;
        alterarMensagem(
            "Estado IDLE confirmado. O controle manual está disponível.",
            "sucesso"
        );
    }

    elementosDashboard.conexao.textContent = "Conectado";
    elementosDashboard.conexao.className = "status sucesso";
    elementosDashboard.estado.textContent = device.status;
    elementosDashboard.horario.textContent = formatarData(device.currentTime);

    elementosDashboard.ntp.textContent = device.ntpSynced
        ? "Sincronizado"
        : "Não sincronizado";
    elementosDashboard.ntp.className = device.ntpSynced
        ? "status sucesso"
        : "status erro";

    elementosDashboard.proximaAlimentacao.textContent = nextSchedule
        ? `${nextSchedule.label || "Sem nome"} — ${nextSchedule.time} — ${nextSchedule.grams} g`
        : "Nenhuma programada";

    elementosDashboard.ultimaAlimentacao.textContent = lastFeed
        ? `${formatarData(lastFeed.timestamp)} — ${lastFeed.grams} g (${lastFeed.trigger})`
        : "Nenhuma registrada";

    elementosDashboard.botaoLiberar.disabled =
        estaOcupado
        || estadoDashboard.liberacaoEmAndamento
        || estadoDashboard.aguardandoConfirmacaoAposFalha;

    if (estaOcupado && !estadoDashboard.liberacaoEmAndamento) {
        alterarMensagem("O alimentador está em operação.");
    }
}

async function obterStatus() {
    if (APP_CONFIG.modoSimulacao) {
        return simuladorDashboard.consultarStatus();
    }

    return requisicaoApi(API_ENDPOINTS.status);
}

async function consultarStatus() {
    if (estadoDashboard.consultaEmAndamento) {
        return;
    }

    estadoDashboard.consultaEmAndamento = true;
    elementosDashboard.botaoAtualizarStatus.disabled = true;

    try {
        const dados = await obterStatus();

        if (!dados?.device) {
            throw new Error("Resposta de status incompleta.");
        }

        atualizarDashboard(dados);
    } catch (erro) {
        elementosDashboard.conexao.textContent = "Desconectado";
        elementosDashboard.conexao.className = "status erro";
        alterarMensagem(
            mensagemDoErro(erro, "Não foi possível consultar o ESP32."),
            "erro"
        );
    } finally {
        estadoDashboard.consultaEmAndamento = false;
        elementosDashboard.botaoAtualizarStatus.disabled = false;
    }
}

function quantidadeValida(gramas) {
    return Number.isInteger(gramas)
        && gramas >= LIMITES.gramasMinimas
        && gramas <= LIMITES.gramasMaximas;
}

async function solicitarAlimentacao(gramas) {
    if (APP_CONFIG.modoSimulacao) {
        registrarSimulacao("Comando de alimentação aceito localmente.", {
            grams: gramas
        });
        return simuladorDashboard.iniciarAlimentacao(gramas);
    }

    return requisicaoApi(API_ENDPOINTS.alimentar, {
        method: "POST",
        body: JSON.stringify({ grams: gramas })
    });
}

function aguardarEstimativaDaAlimentacao(duracaoMs) {
    const tempoDeEspera = Math.max(0, Number(duracaoMs) || 0);

    setTimeout(async () => {
        estadoDashboard.liberacaoEmAndamento = false;
        await consultarStatus();
    }, tempoDeEspera);
}

async function liberarRacao() {
    const gramas = Number(elementosDashboard.quantidadeManual.value);

    if (!quantidadeValida(gramas)) {
        alterarMensagem(MENSAGENS_ERRO_API.INVALID_GRAMS_AMOUNT, "erro");
        return;
    }

    estadoDashboard.liberacaoEmAndamento = true;
    elementosDashboard.botaoLiberar.disabled = true;
    alterarMensagem("Enviando solicitação...");

    try {
        const resposta = await solicitarAlimentacao(gramas);

        const mensagemAceite = APP_CONFIG.modoSimulacao
            ? resposta?.message || "Simulação iniciada no navegador."
            : "Comando aceito pelo ESP32. Aguarde a confirmação pelo status.";

        alterarMensagem(mensagemAceite, "sucesso");
        await consultarStatus();

        // HTTP 202 confirma somente o início. O status confirmará o término.
        aguardarEstimativaDaAlimentacao(resposta?.estimatedDurationMs);
    } catch (erro) {
        const estadoDoDispositivoEIncerto =
            !(erro instanceof ErroApi)
            || erro.statusHttp === 0
            || erro.codigo === "DISPENSER_BUSY";

        estadoDashboard.liberacaoEmAndamento = false;
        estadoDashboard.aguardandoConfirmacaoAposFalha =
            estadoDoDispositivoEIncerto;
        elementosDashboard.botaoLiberar.disabled =
            estadoDoDispositivoEIncerto;
        alterarMensagem(
            mensagemDoErro(
                erro,
                "Não foi possível iniciar a alimentação manual."
            ),
            "erro"
        );
        // Não repetir automaticamente: isso poderia liberar uma porção duplicada.
    }
}

function iniciarDashboard() {
    elementosDashboard.quantidadeManual.min = LIMITES.gramasMinimas;
    elementosDashboard.quantidadeManual.max = LIMITES.gramasMaximas;
    textoLimiteRacao.textContent =
        `Solicite ao ESP32 uma porção entre ${LIMITES.gramasMinimas} g e ${LIMITES.gramasMaximas} g.`;
    elementosDashboard.botaoLiberar.addEventListener("click", liberarRacao);
    elementosDashboard.botaoAtualizarStatus.addEventListener(
        "click",
        consultarStatus
    );
    exibirAvisoDeModo();
    consultarStatus();
    setInterval(consultarStatus, APP_CONFIG.intervaloStatusMs);
}

iniciarDashboard();
