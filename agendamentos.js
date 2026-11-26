const elementosAgendamento = {
    formulario: document.getElementById("formAgendamento"),
    nome: document.getElementById("nome"),
    horario: document.getElementById("horario"),
    quantidade: document.getElementById("quantidade"),
    habilitado: document.getElementById("habilitado"),
    lista: document.getElementById("listaAgendamentos"),
    contador: document.getElementById("contador"),
    mensagem: document.getElementById("mensagemAgendamento"),
    titulo: document.getElementById("tituloFormulario"),
    botaoSalvar: document.getElementById("botaoSalvar"),
    botaoCancelar: document.getElementById("botaoCancelar")
};

const estadoAgendamentos = {
    itens: [],
    idEmEdicao: null
};

function validarAgendamento(agendamento) {
    if (agendamento.label.length > LIMITES.tamanhoMaximoNome) {
        return `O nome deve ter no máximo ${LIMITES.tamanhoMaximoNome} caracteres.`;
    }

    const formatoHorario = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!formatoHorario.test(agendamento.time)) {
        return MENSAGENS_ERRO_API.INVALID_TIME_FORMAT;
    }

    const quantidadeValida = Number.isInteger(agendamento.grams)
        && agendamento.grams >= LIMITES.gramasMinimas
        && agendamento.grams <= LIMITES.gramasMaximas;

    if (!quantidadeValida) {
        return MENSAGENS_ERRO_API.INVALID_GRAMS_AMOUNT;
    }

    return null;
}

function alterarMensagemAgendamento(texto, tipo = "") {
    elementosAgendamento.mensagem.textContent = texto;
    elementosAgendamento.mensagem.className = `mensagem ${tipo}`.trim();
}

function escaparHtml(texto) {
    const elementoTemporario = document.createElement("span");
    elementoTemporario.textContent = texto;
    return elementoTemporario.innerHTML;
}

function criarHtmlDoAgendamento(agendamento) {
    const classeDesativado = agendamento.enabled ? "" : "desativado";
    const textoEstado = agendamento.enabled ? "Ativo" : "Desativado";
    const textoAlternar = agendamento.enabled ? "Desativar" : "Ativar";

    return `
        <article class="item-agendamento ${classeDesativado}">
            <div>
                <h3>${escaparHtml(agendamento.label || "Sem nome")}</h3>
                <p>
                    ${agendamento.time} · ${agendamento.grams} g · ${textoEstado}
                </p>
            </div>
            <div class="acoes-item">
                <button
                    type="button"
                    class="secundario"
                    data-acao="alternar"
                    data-id="${agendamento.id}"
                >${textoAlternar}</button>
                <button
                    type="button"
                    class="secundario"
                    data-acao="editar"
                    data-id="${agendamento.id}"
                >Editar</button>
                <button
                    type="button"
                    class="excluir"
                    data-acao="excluir"
                    data-id="${agendamento.id}"
                >Excluir</button>
            </div>
        </article>
    `;
}

function renderizarAgendamentos() {
    const { itens, idEmEdicao } = estadoAgendamentos;
    const atingiuLimite = itens.length >= APP_CONFIG.limiteAgendamentos;

    elementosAgendamento.contador.textContent =
        `${itens.length}/${APP_CONFIG.limiteAgendamentos}`;
    elementosAgendamento.botaoSalvar.disabled =
        idEmEdicao === null && atingiuLimite;

    if (itens.length === 0) {
        elementosAgendamento.lista.innerHTML =
            "<p>Nenhum agendamento cadastrado.</p>";
        return;
    }

    elementosAgendamento.lista.innerHTML = [...itens]
        .sort((primeiro, segundo) => primeiro.time.localeCompare(segundo.time))
        .map(criarHtmlDoAgendamento)
        .join("");
}

async function buscarAgendamentos() {
    if (APP_CONFIG.modoSimulacao) {
        return armazenamentoSimulado.listarAgendamentos();
    }

    const resposta = await requisicaoApi(API_ENDPOINTS.agendamentos);
    return Array.isArray(resposta?.schedules) ? resposta.schedules : [];
}

async function carregarAgendamentos() {
    try {
        estadoAgendamentos.itens = await buscarAgendamentos();
        renderizarAgendamentos();
    } catch (erro) {
        elementosAgendamento.lista.innerHTML =
            '<p class="erro">Não foi possível carregar os agendamentos.</p>';
        alterarMensagemAgendamento(
            mensagemDoErro(erro, "Falha na comunicação com o ESP32."),
            "erro"
        );
    }
}

function lerFormulario() {
    return {
        label: elementosAgendamento.nome.value.trim(),
        time: elementosAgendamento.horario.value,
        grams: Number(elementosAgendamento.quantidade.value),
        enabled: elementosAgendamento.habilitado.checked
    };
}

function limparFormulario() {
    elementosAgendamento.formulario.reset();
    elementosAgendamento.habilitado.checked = true;
    elementosAgendamento.titulo.textContent = "Novo agendamento";
    elementosAgendamento.botaoSalvar.textContent = "Salvar agendamento";
    elementosAgendamento.botaoCancelar.hidden = true;
    estadoAgendamentos.idEmEdicao = null;
    renderizarAgendamentos();
}

async function persistirAgendamento(agendamento) {
    const { itens, idEmEdicao } = estadoAgendamentos;

    if (APP_CONFIG.modoSimulacao) {
        if (idEmEdicao === null) {
            itens.push({
                id: armazenamentoSimulado.gerarProximoId(),
                ...agendamento
            });
        } else {
            estadoAgendamentos.itens = itens.map((item) =>
                item.id === idEmEdicao
                    ? { ...item, ...agendamento }
                    : item
            );
        }

        armazenamentoSimulado.salvarAgendamentos(
            estadoAgendamentos.itens
        );
        registrarSimulacao(
            idEmEdicao === null
                ? "Agendamento cadastrado localmente."
                : "Agendamento atualizado localmente.",
            agendamento
        );
        return;
    }

    const estaEditando = idEmEdicao !== null;
    const endpoint = estaEditando
        ? API_ENDPOINTS.agendamentoPorId(idEmEdicao)
        : API_ENDPOINTS.agendamentos;

    await requisicaoApi(endpoint, {
        method: estaEditando ? "PUT" : "POST",
        body: JSON.stringify(agendamento)
    });
}

async function salvarAgendamento(evento) {
    evento.preventDefault();
    const agendamento = lerFormulario();
    const erroValidacao = validarAgendamento(agendamento);

    if (erroValidacao) {
        alterarMensagemAgendamento(erroValidacao, "erro");
        return;
    }

    const criandoNovo = estadoAgendamentos.idEmEdicao === null;
    const atingiuLimite =
        estadoAgendamentos.itens.length >= APP_CONFIG.limiteAgendamentos;

    if (criandoNovo && atingiuLimite) {
        alterarMensagemAgendamento(
            MENSAGENS_ERRO_API.SCHEDULE_LIMIT_REACHED,
            "erro"
        );
        return;
    }

    elementosAgendamento.botaoSalvar.disabled = true;

    try {
        await persistirAgendamento(agendamento);
        const mensagemSucesso = criandoNovo
            ? "Agendamento cadastrado."
            : "Agendamento atualizado.";

        limparFormulario();
        await carregarAgendamentos();
        alterarMensagemAgendamento(mensagemSucesso, "sucesso");
    } catch (erro) {
        elementosAgendamento.botaoSalvar.disabled = false;
        alterarMensagemAgendamento(
            mensagemDoErro(erro, "Não foi possível salvar o agendamento."),
            "erro"
        );
    }
}

function iniciarEdicao(id) {
    const agendamento = estadoAgendamentos.itens.find(
        (item) => String(item.id) === String(id)
    );

    if (!agendamento) {
        return;
    }

    estadoAgendamentos.idEmEdicao = agendamento.id;
    elementosAgendamento.nome.value = agendamento.label || "";
    elementosAgendamento.horario.value = agendamento.time;
    elementosAgendamento.quantidade.value = agendamento.grams;
    elementosAgendamento.habilitado.checked = agendamento.enabled;
    elementosAgendamento.titulo.textContent = "Editar agendamento";
    elementosAgendamento.botaoSalvar.textContent = "Salvar alterações";
    elementosAgendamento.botaoSalvar.disabled = false;
    elementosAgendamento.botaoCancelar.hidden = false;
    alterarMensagemAgendamento("");
    elementosAgendamento.formulario.scrollIntoView({ behavior: "smooth" });
}

async function alterarEstado(agendamento) {
    const dadosAtualizados = {
        label: agendamento.label || "",
        time: agendamento.time,
        grams: agendamento.grams,
        enabled: !agendamento.enabled
    };

    if (APP_CONFIG.modoSimulacao) {
        estadoAgendamentos.itens = estadoAgendamentos.itens.map((item) =>
            item.id === agendamento.id
                ? { ...item, ...dadosAtualizados }
                : item
        );
        armazenamentoSimulado.salvarAgendamentos(
            estadoAgendamentos.itens
        );
        registrarSimulacao("Estado do agendamento alterado localmente.", {
            id: agendamento.id,
            ...dadosAtualizados
        });
        return;
    }

    await requisicaoApi(
        API_ENDPOINTS.agendamentoPorId(agendamento.id),
        {
            method: "PUT",
            body: JSON.stringify(dadosAtualizados)
        }
    );
}

async function excluirAgendamento(agendamento) {
    if (APP_CONFIG.modoSimulacao) {
        estadoAgendamentos.itens = estadoAgendamentos.itens.filter(
            (item) => item.id !== agendamento.id
        );
        armazenamentoSimulado.salvarAgendamentos(
            estadoAgendamentos.itens
        );
        registrarSimulacao("Agendamento excluído localmente.", {
            id: agendamento.id
        });
        return;
    }

    await requisicaoApi(
        API_ENDPOINTS.agendamentoPorId(agendamento.id),
        { method: "DELETE" }
    );
}

async function executarAcaoDaLista(evento) {
    const botao = evento.target.closest("button[data-acao]");

    if (!botao) {
        return;
    }

    const agendamento = estadoAgendamentos.itens.find(
        (item) => String(item.id) === botao.dataset.id
    );

    if (!agendamento) {
        return;
    }

    if (botao.dataset.acao === "editar") {
        iniciarEdicao(agendamento.id);
        return;
    }

    botao.disabled = true;

    try {
        if (botao.dataset.acao === "alternar") {
            await alterarEstado(agendamento);
            alterarMensagemAgendamento(
                `Agendamento ${agendamento.enabled ? "desativado" : "ativado"}.`,
                "sucesso"
            );
        }

        if (botao.dataset.acao === "excluir") {
            const identificacao = agendamento.label || agendamento.time;
            const confirmou = window.confirm(
                `Excluir o agendamento “${identificacao}”?`
            );

            if (!confirmou) {
                botao.disabled = false;
                return;
            }

            await excluirAgendamento(agendamento);

            if (estadoAgendamentos.idEmEdicao === agendamento.id) {
                limparFormulario();
            }

            alterarMensagemAgendamento("Agendamento excluído.", "sucesso");
        }

        await carregarAgendamentos();
    } catch (erro) {
        botao.disabled = false;
        alterarMensagemAgendamento(
            mensagemDoErro(erro, "Não foi possível concluir a operação."),
            "erro"
        );
    }
}

function iniciarPaginaDeAgendamentos() {
    elementosAgendamento.nome.maxLength = LIMITES.tamanhoMaximoNome;
    elementosAgendamento.quantidade.min = LIMITES.gramasMinimas;
    elementosAgendamento.quantidade.max = LIMITES.gramasMaximas;
    elementosAgendamento.formulario.addEventListener(
        "submit",
        salvarAgendamento
    );
    elementosAgendamento.botaoCancelar.addEventListener(
        "click",
        limparFormulario
    );
    elementosAgendamento.lista.addEventListener(
        "click",
        executarAcaoDaLista
    );

    exibirAvisoDeModo();
    carregarAgendamentos();
}

iniciarPaginaDeAgendamentos();
