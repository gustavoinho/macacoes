import { useState, useEffect, useRef } from "react";
import "./style.css";
import jsPDF from "jspdf";
import Scanner from "../src/components/Scanner";
import { loadItems, saveItems, loadUsageHistory, saveUsageHistory } from "./storage";

const STORAGE_UPDATE_KEY = "macacoes_ultima_atualizacao";

export default function App() {
  const [history, setHistory] = useState([]); // pilha de desfazer
  const [usageHistory, setUsageHistory] = useState([]);
  const [historySearch, setHistorySearch] = useState("");
  const [historyCodeFilter, setHistoryCodeFilter] = useState("");
  const [filtroDataFinal, setFiltroDataFinal] = useState("");
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [tab, setTab] = useState("estoque");
  const [search, setSearch] = useState("");
  const [scanning, setScanning] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [openItem, setOpenItem] = useState(null);
  const [dark, setDark] = useState(false);

  const [ultimaAtualizacao, setUltimaAtualizacao] = useState("");
  const ultimoSnapshotSalvo = useRef(null);

  const [showPDFModal, setShowPDFModal] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);

  const [form, setForm] = useState({
    numero: "",
    codigo: "",
    tamanho: "",
    data: "",
    nome: "",
  });

  /* =========================================================
     CARREGAMENTO INICIAL
  ========================================================= */

  useEffect(() => {
    const dados = loadItems();

    const dadosSeguros = Array.isArray(dados) ? dados : [];
    const historicoCarregado = loadUsageHistory();

    setItems(dadosSeguros);
    setUsageHistory(historicoCarregado);

    // Guarda o estado inicial sem considerá-lo uma alteração.
    // Assim, abrir/recarregar o app não muda a data da atualização.
    ultimoSnapshotSalvo.current = JSON.stringify({
      items: dadosSeguros,
      usageHistory: historicoCarregado,
    });

    const ultima = localStorage.getItem(STORAGE_UPDATE_KEY);

    if (ultima) {
      setUltimaAtualizacao(ultima);
    }

    setLoaded(true);
  }, []);

  /* =========================================================
     SALVAMENTO AUTOMÁTICO + ÚLTIMA ATUALIZAÇÃO
  ========================================================= */

  useEffect(() => {
    if (!loaded) return;

    // Continua salvando os dados normalmente.
    saveItems(items);
    saveUsageHistory(usageHistory);

    // Compara os dados atuais com o último estado salvo.
    // Só registra atualização quando algum dado realmente mudou.
    const snapshotAtual = JSON.stringify({ items, usageHistory });

    if (ultimoSnapshotSalvo.current === null) {
      ultimoSnapshotSalvo.current = snapshotAtual;
      return;
    }

    if (ultimoSnapshotSalvo.current !== snapshotAtual) {
      const agora = new Date().toISOString();

      localStorage.setItem(STORAGE_UPDATE_KEY, agora);
      setUltimaAtualizacao(agora);
      ultimoSnapshotSalvo.current = snapshotAtual;
    }
  }, [items, usageHistory, loaded]);

  /* =========================================================
     FORMATAR DATA/HORA
  ========================================================= */

  const formatarUltimaAtualizacao = () => {
    if (!ultimaAtualizacao) {
      return "Nenhuma alteração registrada";
    }

    const data = new Date(ultimaAtualizacao);

    if (Number.isNaN(data.getTime())) {
      return "Nenhuma alteração registrada";
    }

    return data.toLocaleString("pt-BR", {
      dateStyle: "short",
      timeStyle: "medium",
    });
  };

  /* =========================================================
     SOM
  ========================================================= */

  const beep = () => {
    try {
      const ctx = new (
        window.AudioContext || window.webkitAudioContext
      )();

      const o = ctx.createOscillator();
      const g = ctx.createGain();

      o.type = "square";
      o.frequency.value = 1200;
      g.gain.value = 0.05;

      o.connect(g);
      g.connect(ctx.destination);

      o.start();

      setTimeout(() => {
        o.stop();
        ctx.close();
      }, 60);
    } catch {}
  };

  /* =========================================================
     HISTÓRICO / DESFAZER
  ========================================================= */

  const salvarHistorico = () => {
    setHistory((prev) => [...prev, { items, usageHistory }]);
  };

  const desfazer = () => {
    if (history.length === 0) {
      alert("Nada para desfazer!");
      return;
    }

    const ultima = history[history.length - 1];

    setItems(ultima.items);
    setUsageHistory(ultima.usageHistory || []);
    setHistory((prev) => prev.slice(0, -1));
  };

  /* =========================================================
     EXPORT JSON
  ========================================================= */

  const exportJSON = () => {
    const data = JSON.stringify({ versao: 2, items, historicoUso: usageHistory }, null, 2);

    const blob = new Blob([data], {
      type: "application/json",
    });

    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");

    a.href = url;
    a.download = "dados.json";

    a.click();

    URL.revokeObjectURL(url);
  };

  /* =========================================================
     IMPORT JSON
  ========================================================= */

  const importJSON = (e) => {
    const file = e.target.files[0];

    if (!file) return;

    const reader = new FileReader();

    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target.result);

        if (Array.isArray(data)) {
          // Compatibilidade com backups antigos (somente lista de macacões).
          salvarHistorico();
          setItems(data);
          alert("Backup antigo importado. O histórico anterior foi mantido.");
        } else if (data && Array.isArray(data.items)) {
          salvarHistorico();
          setItems(data.items);
          setUsageHistory(Array.isArray(data.historicoUso) ? data.historicoUso : []);
          alert("Backup importado com macacões e histórico de uso!");
        } else {
          alert("Arquivo inválido!");
        }
      } catch {
        alert("Erro ao ler JSON!");
      }

      e.target.value = "";
    };

    reader.readAsText(file);
  };

  /* =========================================================
     SCANNER
  ========================================================= */

  const handleNotFound = (code) => {
    const ok = confirm("Item não existe. Deseja adicionar?");

    if (!ok) return;

    setForm({
      numero: "",
      codigo: code,
      tamanho: "",
      data: "",
      nome: "",
    });

    setShowForm(true);
    setScanning(false);
  };

  const handleScan = (code) => {
    const codigo = String(code || "").trim();

    const found = items.find(
      (i) =>
        String(i.codigo || "").toLowerCase() ===
        codigo.toLowerCase()
    );

    if (found) {
      beep();

      setSearch(codigo);
      setTab("todos");

      salvarHistorico();

      setScanning(false);
      return;
    }

    beep();
    handleNotFound(codigo);
  };

  /* =========================================================
     PESQUISA
     Agora pesquisa:
     - Código
     - Nome
     - Número
     - Tamanho
  ========================================================= */

  const handleSearchKey = (e) => {
    if (e.key !== "Enter") return;

    const termo = search.trim().toLowerCase();

    if (!termo) return;

    const found = items.find((i) => {
      const codigo = String(i.codigo || "").toLowerCase();
      const nome = String(i.nome || "").toLowerCase();
      const numero = String(i.numero || "").toLowerCase();
      const tamanho = String(i.tamanho || "").toLowerCase();

      return (
        codigo.includes(termo) ||
        nome.includes(termo) ||
        numero.includes(termo) ||
        tamanho.includes(termo)
      );
    });

    if (!found) {
      handleNotFound(search.trim());
      return;
    }

    beep();

    setTab("todos");
    setOpenItem(found.id);
  };

  /* =========================================================
     REGISTRAR CADA RETIRADA PARA USO
  ========================================================= */

  const registrarUso = (item, nome, data) => {
    const nomeLimpo = String(nome || "").trim();
    if (!nomeLimpo) return;
    const dataUso = data || new Date().toISOString().slice(0, 10);
    setUsageHistory((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        itemId: item.id,
        numero: item.numero || "",
        codigo: item.codigo || "",
        tamanho: item.tamanho || "",
        nome: nomeLimpo,
        data: dataUso,
        registradoEm: new Date().toISOString(),
      },
    ]);
  };

  /* =========================================================
     ADICIONAR / EDITAR
  ========================================================= */

  const addItem = () => {
    if (!form.numero || !form.codigo) {
      alert("Preencha Número e Código!");
      return;
    }

    const codigoLimpo = form.codigo.trim();

    if (!codigoLimpo) {
      alert("Digite um código válido!");
      return;
    }

    const jaExiste = items.some(
      (i) =>
        String(i.codigo || "").trim().toLowerCase() ===
          codigoLimpo.toLowerCase() &&
        i.id !== editingId
    );

    if (jaExiste) {
      alert("Esse item já existe!");
      return;
    }

    const destinoStatus = ["estoque", "lavagem", "uso", "perdidos"].includes(tab) ? tab : "estoque";
    if (destinoStatus === "uso" && !String(form.nome || "").trim()) {
      alert("Informe o nome de quem está usando o macacão.");
      return;
    }

    salvarHistorico();

    if (editingId) {
      const original = items.find((i) => i.id === editingId);
      const atualizado = {
        ...original,
        ...form,
        nome: destinoStatus === "uso" ? form.nome.trim() : (original?.nome || ""),
        codigo: codigoLimpo,
        status: destinoStatus === "perdidos" ? (original?.status || "estoque") : destinoStatus,
        lastStatus: destinoStatus === "perdidos" ? (original?.lastStatus || "estoque") : destinoStatus,
        perdido: destinoStatus === "perdidos" ? true : (original?.perdido || false),
      };
      setItems(items.map((i) => i.id === editingId ? atualizado : i));

      // O histórico é registrado no momento da mudança para "Em Uso",
      // após a confirmação do usuário. Editar o nome depois não cria
      // um registro novo automaticamente.

      setEditingId(null);
    } else {
      const novoItem = {
        ...form,
        codigo: codigoLimpo,
        nome: destinoStatus === "uso" ? form.nome.trim() : "",
        status: destinoStatus === "perdidos" ? "estoque" : destinoStatus,
        perdido: destinoStatus === "perdidos",
        lastStatus: destinoStatus === "perdidos" ? "estoque" : destinoStatus,
        devolvidoArmario: false,
        id: Date.now(),
      };
      setItems([...items, novoItem]);
      if (destinoStatus === "uso") registrarUso(novoItem, form.nome, form.data);
    }

    setForm({
      numero: "",
      codigo: "",
      tamanho: "",
      data: "",
      nome: "",
    });

    setShowForm(false);
  };

  /* =========================================================
     ALTERAR STATUS
  ========================================================= */

  const toggleStatus = (id) => {
    const item = items.find((i) => i.id === id);
    if (!item) return;

    salvarHistorico();

    // Ciclo direto: Estoque -> Lavagem -> Em Uso -> Estoque.
    // Entrar em "Em Uso" não abre mais o formulário automaticamente.
    const novoStatus =
      item.status === "estoque"
        ? "lavagem"
        : item.status === "lavagem"
        ? "uso"
        : "estoque";

    const dataHoje = new Date().toISOString().slice(0, 10);
    let nomeAtualizado = novoStatus === "estoque" ? "" : (item.nome || "");
    let registrarNoHistorico = false;

    // Ao entrar em "Em Uso", pergunta se a retirada deve ser registrada.
    // Se confirmado, solicita o nome caso o item ainda não tenha um.
    if (novoStatus === "uso") {
      registrarNoHistorico = window.confirm(
        "Deseja adicionar esta retirada ao Histórico de Uso?"
      );

      if (registrarNoHistorico) {
        const nomeInformado = window.prompt(
          "Nome da pessoa que está utilizando o macacão:",
          String(item.nome || "")
        );

        if (nomeInformado === null || !nomeInformado.trim()) {
          registrarNoHistorico = false;
        } else {
          nomeAtualizado = nomeInformado.trim();
        }
      }
    }

    const atualizado = {
      ...item,
      status: novoStatus,
      lastStatus: novoStatus,
      data: novoStatus === "uso" ? dataHoje : item.data,
      nome: nomeAtualizado,
      devolvidoArmario: novoStatus === "uso" ? false : item.devolvidoArmario,
    };

    setItems(items.map((i) => i.id === id ? atualizado : i));

    if (novoStatus === "uso") {
      if (registrarNoHistorico) {
        registrarUso(atualizado, atualizado.nome, atualizado.data);
      }
      setTab("uso");
    }
  };

  /* =========================================================
     PERDIDO
  ========================================================= */

  const toggleP = (id) => {
    salvarHistorico();

    setItems(
      items.map((i) => {
        if (i.id !== id) return i;

        if (!i.perdido) {
          return {
            ...i,
            perdido: true,
            lastStatus: i.status,
            status: "perdido",
            devolvidoArmario: false,
          };
        }

        return {
          ...i,
          perdido: false,
          status: i.lastStatus
            ? i.lastStatus
            : "estoque",
        };
      })
    );
  };

  /* =========================================================
     ARMÁRIO / DEVOLVIDO
     Somente usado em "Em Uso"
  ========================================================= */

  const toggleArmario = (id) => {
    salvarHistorico();

    setItems(
      items.map((i) => {
        if (i.id !== id) return i;

        return {
          ...i,
          devolvidoArmario: !i.devolvidoArmario,
        };
      })
    );
  };

  /* =========================================================
     EDITAR
  ========================================================= */

  const startEdit = (item) => {
    setForm({
      numero: item.numero || "",
      codigo: item.codigo || "",
      tamanho: item.tamanho || "",
      data: item.data || "",
      nome: item.nome || "",
    });

    setTab(item.perdido ? "perdidos" : (item.status || "estoque"));
    setEditingId(item.id);
    setShowForm(true);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setShowForm(false);

    setForm({
      numero: "",
      codigo: "",
      tamanho: "",
      data: "",
      nome: "",
    });
  };

  /* =========================================================
     EXCLUIR
  ========================================================= */

  const removeItem = (id) => {
    if (!confirm("Excluir item?")) return;

    salvarHistorico();

    setItems(items.filter((i) => i.id !== id));
  };

  // Exclui somente o registro selecionado do Histórico de Uso.
  const removeUsageRecord = (id) => {
    if (!window.confirm("Deseja excluir este registro do Histórico de Uso?")) return;

    salvarHistorico();
    setUsageHistory((prev) => prev.filter((registro) => registro.id !== id));
  };

  /* =========================================================
     FILTRO
  ========================================================= */

  const filtered = items.filter((i) => {
    const termo = search.trim().toLowerCase();

    const codigo = String(i.codigo || "").toLowerCase();
    const nome = String(i.nome || "").toLowerCase();
    const numero = String(i.numero || "").toLowerCase();
    const tamanho = String(i.tamanho || "").toLowerCase();

    const matchSearch =
      !termo ||
      codigo.includes(termo) ||
      nome.includes(termo) ||
      numero.includes(termo) ||
      tamanho.includes(termo);

    if (!matchSearch) return false;

    if (tab === "estoque") {
      return i.status === "estoque" && !i.perdido;
    }

    if (tab === "lavagem") {
      return i.status === "lavagem" && !i.perdido;
    }

    if (tab === "uso") {
      return i.status === "uso" && !i.perdido;
    }

    if (tab === "perdidos") {
      return i.perdido;
    }

    if (tab === "todos") {
      return true;
    }

    if (tab === "historico") return false;

    return true;
  });

  /* =========================================================
     CONTADORES
  ========================================================= */

  const count = {
    estoque: items.filter(
      (i) => i.status === "estoque" && !i.perdido
    ).length,

    lavagem: items.filter(
      (i) => i.status === "lavagem" && !i.perdido
    ).length,

    uso: items.filter(
      (i) => i.status === "uso" && !i.perdido
    ).length,

    perdidos: items.filter((i) => i.perdido).length,

    todos: items.length,
  };

  /* =========================================================
     PDF
  ========================================================= */

  const gerarPDF = (tipoRelatorio) => {
    if (!tipoRelatorio) return;

    setPdfLoading(true);

    setTimeout(() => {
      try {
        const doc = new jsPDF();

        let y = 15;

        const safe = (v) =>
          v !== undefined && v !== null
            ? String(v)
            : "";

        const estoque = items.filter(
          (i) => i.status === "estoque" && !i.perdido
        );

        const lavagem = items.filter(
          (i) => i.status === "lavagem" && !i.perdido
        );

        const uso = items.filter(
          (i) => i.status === "uso" && !i.perdido
        );

        const perdidos = items.filter(
          (i) => i.perdido
        );

        const writeUsageHistory = () => {
          verificarPagina();
          doc.setFontSize(14);
          doc.setFont(undefined, "bold");
          doc.text(`HISTÓRICO DE USO (${usageHistory.length})`, 10, y);
          y += 8;
          doc.setFontSize(9);
          doc.setFont(undefined, "bold");
          doc.text("Data / Código / Número / Nome / Tamanho", 10, y);
          y += 6;
          doc.setFont(undefined, "normal");
          usageHistory.forEach((h) => {
            verificarPagina();
            const linha = `${safe(h.data)} / ${safe(h.codigo)} / ${safe(h.numero)} / ${safe(h.nome)} / ${safe(h.tamanho)}`;
            const linhas = doc.splitTextToSize(linha, 185);
            doc.text(linhas, 10, y);
            y += 5 * linhas.length + 2;
          });
          y += 6;
        };

        const drawWatermark = () => {
          try {
            const gState = doc.GState({
              opacity: 0.08,
            });

            doc.setGState(gState);

            doc.setFontSize(30);
            doc.setTextColor(0, 0, 0);

            doc.text(
              "Gustavo Henrique Ribeiro",
              105,
              150,
              {
                align: "center",
                angle: 45,
              }
            );

            doc.setGState(
              doc.GState({
                opacity: 1,
              })
            );
          } catch {
            // Compatibilidade caso GState não esteja disponível
          }

          doc.setFontSize(10);
          doc.setTextColor(0, 0, 0);
        };

        const verificarPagina = () => {
          if (y > 270) {
            drawWatermark();
            doc.addPage();
            y = 15;
            drawWatermark();
          }
        };

        const write = (title, list, type) => {
          verificarPagina();

          doc.setFontSize(14);
          doc.setFont(undefined, "bold");

          doc.text(
            `${title} (${list.length})`,
            10,
            y
          );

          y += 8;

          doc.setFontSize(9);
          doc.setFont(undefined, "bold");

          if (type === "lavagem") {
            doc.text(
              "Número / Código / Tamanho / Data",
              10,
              y
            );
          } else if (type === "uso") {
            doc.text(
              "Número / Código / Tamanho / Data / Nome / Devolvido?",
              10,
              y
            );
          } else {
            doc.text(
              "Número / Código / Tamanho",
              10,
              y
            );
          }

          y += 6;

          doc.setFont(undefined, "normal");

          list.forEach((i) => {
            verificarPagina();

            let linha = "";

            if (type === "lavagem") {
              const dataFinal =
                calcularDataFinal(i.data);

              linha = `${safe(i.numero)} / ${safe(
                i.codigo
              )} / ${safe(i.tamanho)} / ${safe(
                dataFinal
              )}`;
            } else if (type === "uso") {
              const devolvido =
                i.devolvidoArmario ? "Sim" : "Não";

              linha = `${safe(i.numero)} / ${safe(
                i.codigo
              )} / ${safe(i.tamanho)} / ${safe(
                i.data
              )} / ${safe(i.nome)} / ${devolvido}`;
            } else {
              linha = `${safe(i.numero)} / ${safe(
                i.codigo
              )} / ${safe(i.tamanho)}`;
            }

            const linhas = doc.splitTextToSize(
              linha,
              185
            );

            doc.text(linhas, 10, y);

            y += 5 * linhas.length + 2;
          });

          y += 6;
        };

        drawWatermark();

        doc.setFontSize(18);
        doc.setFont(undefined, "bold");

        doc.text(
          "RELATÓRIO DE MACACÕES",
          10,
          y
        );

        y += 7;

        doc.setFontSize(9);
        doc.setFont(undefined, "normal");

        doc.text(
          `Gerado em: ${new Date().toLocaleString(
            "pt-BR"
          )}`,
          10,
          y
        );

        y += 10;

        if (tipoRelatorio === "estoque") {
          write("ESTOQUE", estoque, "estoque");
        }

        if (tipoRelatorio === "lavagem") {
          write("LAVAGEM", lavagem, "lavagem");
        }

        if (tipoRelatorio === "uso") {
          write("EM USO", uso, "uso");
        }

        if (tipoRelatorio === "perdidos") {
          write(
            "PERDIDOS",
            perdidos,
            "perdidos"
          );
        }

        if (tipoRelatorio === "historico") {
          writeUsageHistory();
        }

        if (tipoRelatorio === "todos") {
          write(
            "ESTOQUE",
            estoque,
            "estoque"
          );

          write(
            "LAVAGEM",
            lavagem,
            "lavagem"
          );

          write(
            "EM USO",
            uso,
            "uso"
          );

          write(
            "PERDIDOS",
            perdidos,
            "perdidos"
          );
          writeUsageHistory();
        }

        doc.save(
          `relatorio-${tipoRelatorio}.pdf`
        );
      } catch (error) {
        console.error(error);
        alert(
          "Não foi possível gerar o PDF."
        );
      } finally {
        setPdfLoading(false);
        setShowPDFModal(false);
      }
    }, 150);
  };

  /* =========================================================
     DATA FINAL DA LAVAGEM
  ========================================================= */

  const calcularDataFinal = (data) => {
    if (!data) return "";

    const [ano, mes, dia] = data
      .split("-")
      .map(Number);

    const d = new Date(
      ano,
      mes - 1,
      dia
    );

    const diaSemana = d.getDay();

    if (diaSemana === 1) {
      // SEG → SEX
      d.setDate(d.getDate() + 4);
    } else if (diaSemana === 3) {
      // QUA → SEG
      d.setDate(d.getDate() + 5);
    } else if (diaSemana === 5) {
      // SEX → QUA
      d.setDate(d.getDate() + 5);
    } else {
      return "Funciona somente: Seg/Qua/Sex";
    }

    return d.toLocaleDateString("pt-BR");
  };

  /* =========================================================
     RENDER
  ========================================================= */

  return (
    <div className={`app ${dark ? "dark" : ""}`}>
      <div className="app-shell">

        {/* HEADER */}
        <header className="header">
          <div>
            <div className="eyebrow">
              CONTROLE DE ESTOQUE
            </div>

            <h1 className="title">
              Controle de Macacões
            </h1>

            <div className="last-update">
              <span className="update-dot"></span>

              <span>
                Última atualização:
              </span>

              <strong>
                {formatarUltimaAtualizacao()}
              </strong>
            </div>
          </div>

          <button
            className="theme-btn"
            onClick={() => setDark(!dark)}
          >
            {dark ? "☀️" : "🌙"}
            <span>
              {dark ? "Modo Claro" : "Modo Noturno"}
            </span>
          </button>
        </header>

        {/* BARRA PRINCIPAL */}
        <div className="top-bar">
          <button
            className="action-btn undo-btn"
            onClick={desfazer}
          >
            ↩️ <span>Desfazer</span>
          </button>

          <div className="search-box">
            <span className="search-icon">
              🔎
            </span>

            <input
              placeholder="Pesquisar por código, nome, número ou tamanho..."
              value={search}
              onChange={(e) =>
                setSearch(e.target.value)
              }
              onKeyDown={handleSearchKey}
            />

            {search && (
              <button
                className="clear-search"
                onClick={() => {
                  setSearch("");
                  setOpenItem(null);
                }}
              >
                ×
              </button>
            )}
          </div>

          <button
            className="action-btn scanner-btn"
            onClick={() => setScanning(true)}
            title="Escanear código"
          >
            📷
          </button>

          <button
            className="action-btn pdf-btn"
            onClick={() =>
              setShowPDFModal(true)
            }
          >
            📄 <span>PDF</span>
          </button>

          <button
            className="action-btn export-btn"
            onClick={exportJSON}
          >
            📤 <span>Exportar</span>
          </button>

          <button
            className="action-btn import-btn"
            onClick={() =>
              document
                .getElementById("import-json")
                .click()
            }
          >
            📥 <span>Importar</span>
          </button>

          <input
            id="import-json"
            type="file"
            accept="application/json"
            style={{ display: "none" }}
            onChange={importJSON}
          />
        </div>

        {/* ABAS */}
        <div className="tabs">
          <button
            className={`tab-btn estoque ${
              tab === "estoque" ? "active" : ""
            }`}
            onClick={() => setTab("estoque")}
          >
            <span className="tab-icon">📦</span>
            <span>Estoque</span>
            <b>{count.estoque}</b>
          </button>

          <button
            className={`tab-btn uso ${
              tab === "uso" ? "active" : ""
            }`}
            onClick={() => setTab("uso")}
          >
            <span className="tab-icon">👤</span>
            <span>Em Uso</span>
            <b>{count.uso}</b>
          </button>

          <button
            className={`tab-btn lavagem ${
              tab === "lavagem" ? "active" : ""
            }`}
            onClick={() => setTab("lavagem")}
          >
            <span className="tab-icon">🧺</span>
            <span>Lavagem</span>
            <b>{count.lavagem}</b>
          </button>

          <button
            className={`tab-btn perdidos ${
              tab === "perdidos" ? "active" : ""
            }`}
            onClick={() =>
              setTab("perdidos")
            }
          >
            <span className="tab-icon">⚠️</span>
            <span>Perdidos</span>
            <b>{count.perdidos}</b>
          </button>

          <button
            className={`tab-btn todos ${
              tab === "todos" ? "active" : ""
            }`}
            onClick={() => setTab("todos")}
          >
            <span className="tab-icon">📋</span>
            <span>Todos</span>
            <b>{count.todos}</b>
          </button>

          <button
            className={`tab-btn todos ${tab === "historico" ? "active" : ""}`}
            onClick={() => { setTab("historico"); setSearch(""); setHistoryCodeFilter(""); }}
          >
            <span className="tab-icon">🕘</span>
            <span>Histórico</span>
            <b>{usageHistory.length}</b>
          </button>
        </div>

        {/* NOVO MACACÃO */}
        <button
          className="add-btn"
          onClick={() =>
            setShowForm(!showForm)
          }
        >
          <span className="add-icon">
            {showForm ? "−" : "+"}
          </span>

          {showForm
            ? "Fechar formulário"
            : "Novo Macacão"}
        </button>

        {/* FORMULÁRIO */}
        {showForm && (
          <div className="form">
            <div className="form-header">
              <div>
                <span className="form-eyebrow">
                  {editingId
                    ? "EDIÇÃO"
                    : "CADASTRO"}
                </span>

                <h2>
                  {editingId
                    ? "Editar macacão"
                    : "Cadastrar novo macacão"}
                </h2>
              </div>

              <span className="form-badge">
                {tab === "uso"
                  ? "EM USO"
                  : tab === "lavagem"
                  ? "LAVAGEM"
                  : tab === "perdidos"
                  ? "PERDIDO"
                  : "ESTOQUE"}
              </span>
            </div>

            <div className="form-grid">
              <div className="field">
                <label>Número</label>

                <input
                  placeholder="Ex.: 32"
                  value={form.numero}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      numero: e.target.value,
                    })
                  }
                />
              </div>

              <div className="field">
                <label>Código</label>

                <div className="input-with-button">
                  <input
                    placeholder="Código do macacão"
                    value={form.codigo}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        codigo:
                          e.target.value,
                      })
                    }
                  />

                  <button
                    onClick={() =>
                      setScanning(true)
                    }
                    title="Escanear código"
                  >
                    📷
                  </button>
                </div>
              </div>

              <div className="field">
                <label>Tamanho</label>

                <input
                  placeholder="Ex.: M"
                  value={form.tamanho}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      tamanho:
                        e.target.value,
                    })
                  }
                />
              </div>

              <div className="field">
                <label>Data</label>

                <input
                  type="date"
                  value={form.data}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      data: e.target.value,
                    })
                  }
                />
              </div>

              {tab === "uso" && (
                <div className="field full">
                  <label>Nome da pessoa</label>

                  <input
                    placeholder="Nome de quem está usando"
                    value={form.nome}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        nome: e.target.value,
                      })
                    }
                  />
                </div>
              )}
            </div>

            <div className="form-actions">
              <button
                className="save-btn"
                onClick={addItem}
              >
                {editingId
                  ? "✓ Atualizar"
                  : "✓ Salvar"}
              </button>

              <button
                className="cancel-btn"
                onClick={cancelEdit}
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* INDICADOR DA PESQUISA */}
        {search.trim() && (
          <div className="search-result-info">
            <span>🔎</span>

            <span>
              Pesquisando por:
              <strong> "{search}"</strong>
            </span>

            <span className="result-count">
              {filtered.length} resultado
              {filtered.length !== 1
                ? "s"
                : ""}
            </span>
          </div>
        )}

        {/* LISTA */}
        <div className="list">
          {filtered.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                {search
                  ? "🔍"
                  : tab === "perdidos"
                  ? "🎉"
                  : "📦"}
              </div>

              <h3>
                {search
                  ? "Nenhum resultado encontrado"
                  : "Nenhum macacão nesta aba"}
              </h3>

              <p>
                {search
                  ? "Tente pesquisar por outro código, nome, número ou tamanho."
                  : "Os macacões cadastrados aparecerão aqui."}
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                className={`item ${
                  openItem === item.id
                    ? "expanded"
                    : ""
                } ${
                  item.perdido
                    ? "item-lost"
                    : ""
                }`}
              >
                {/* BOTÃO P */}
                <button
                  className={`item-action p ${
                    item.perdido
                      ? "selected"
                      : ""
                  }`}
                  onClick={() =>
                    toggleP(item.id)
                  }
                  title={
                    item.perdido
                      ? "Remover dos perdidos"
                      : "Marcar como perdido"
                  }
                >
                  P
                </button>

                {/* BOTÃO ARMÁRIO
                    SOMENTE EM USO
                */}
                {tab === "uso" &&
                  item.status === "uso" &&
                  !item.perdido && (
                    <button
                      className={`item-action armario ${
                        item.devolvidoArmario
                          ? "selected"
                          : ""
                      }`}
                      onClick={() =>
                        toggleArmario(
                          item.id
                        )
                      }
                      title={
                        item.devolvidoArmario
                          ? "Macacão marcado como devolvido ao armário"
                          : "Marcar como devolvido ao armário"
                      }
                    >
                      🗄️
                    </button>
                  )}

                {/* INFORMAÇÕES */}
                <div
                  className="item-main"
                  onClick={() =>
                    setOpenItem(
                      openItem === item.id
                        ? null
                        : item.id
                    )
                  }
                >
                  <div className="item-heading">
                    <div>
                      <span className="item-label">
                        MACACÃO
                      </span>

                      <strong>
                        {item.numero}
                      </strong>
                    </div>

                    <span
                      className={`status-pill ${item.status} ${
                        item.perdido
                          ? "lost"
                          : ""
                      }`}
                    >
                      {item.perdido
                        ? "PERDIDO"
                        : item.status ===
                          "uso"
                        ? "EM USO"
                        : item.status.toUpperCase()}
                    </span>
                  </div>

                  <div className="item-summary">
                    <span>
                      <small>Código</small>
                      {item.codigo}
                    </span>

                    <span>
                      <small>Tamanho</small>
                      {item.tamanho ||
                        "—"}
                    </span>

                    {item.status ===
                      "uso" &&
                      item.nome && (
                        <span>
                          <small>Nome</small>
                          {item.nome}
                        </span>
                      )}
                  </div>

                  {/* DETALHES */}
                  {openItem === item.id && (
                    <div className="item-details">
                      <div className="detail">
                        <span>
                          Código
                        </span>
                        <strong>
                          {item.codigo ||
                            "—"}
                        </strong>
                      </div>

                      <div className="detail">
                        <span>
                          Número
                        </span>
                        <strong>
                          {item.numero ||
                            "—"}
                        </strong>
                      </div>

                      <div className="detail">
                        <span>
                          Tamanho
                        </span>
                        <strong>
                          {item.tamanho ||
                            "—"}
                        </strong>
                      </div>

                      <div className="detail">
                        <span>Data</span>
                        <strong>
                          {item.data ||
                            "—"}
                        </strong>
                      </div>

                      {item.status ===
                        "uso" && (
                        <>
                          <div className="detail full-detail">
                            <span>
                              Nome
                            </span>

                            <strong>
                              {item.nome ||
                                "—"}
                            </strong>
                          </div>

                          <div className="detail full-detail">
                            <span>
                              Devolvido ao
                              armário
                            </span>

                            <strong
                              className={
                                item.devolvidoArmario
                                  ? "yes"
                                  : "no"
                              }
                            >
                              {item.devolvidoArmario
                                ? "✓ Sim"
                                : "✕ Não"}
                            </strong>
                          </div>
                        </>
                      )}

                      {item.status ===
                        "lavagem" &&
                        !item.perdido && (
                          <div className="detail full-detail">
                            <span>
                              Data final
                            </span>

                            <strong>
                              {calcularDataFinal(
                                item.data
                              )}
                            </strong>
                          </div>
                        )}
                    </div>
                  )}
                </div>

                {/* STATUS */}
                {!item.perdido && (
                  <button
                    className={`status-change ${item.status}`}
                    onClick={() =>
                      toggleStatus(
                        item.id
                      )
                    }
                    title="Alterar status"
                  >
                    {item.status ===
                    "estoque"
                      ? "📦 Estoque"
                      : item.status ===
                        "lavagem"
                      ? "🧺 Lavagem"
                      : item.status ===
                        "uso"
                      ? "👤 Em Uso"
                      : item.status}
                  </button>
                )}

                {/* HISTÓRICO INDIVIDUAL */}
                <button
                  className="item-action history-action"
                  onClick={() => {
                    setTab("historico");
                    setSearch("");
                    setHistoryCodeFilter(String(item.codigo || ""));
                    setHistorySearch("");
                  }}
                  title="Ver histórico de uso deste macacão"
                >
                  🕘
                </button>

                {/* EDITAR */}
                <button
                  className="item-action edit"
                  onClick={() =>
                    startEdit(item)
                  }
                  title="Editar"
                >
                  ✏️
                </button>

                {/* EXCLUIR */}
                <button
                  className="item-action delete"
                  onClick={() =>
                    removeItem(item.id)
                  }
                  title="Excluir"
                >
                  ❌
                </button>
              </div>
            ))
          )}
        </div>

        {tab === "historico" && (
          <section className="history-panel">
            <div className="history-header">
              <div>
                <span className="form-eyebrow">REGISTROS DE UTILIZAÇÃO</span>
                <h2>Histórico de uso</h2>
                <p>Consulte todas as pessoas que já utilizaram cada macacão.</p>
              </div>
              {historyCodeFilter && (
                <button className="cancel-btn" onClick={() => setHistoryCodeFilter("")}>
                  Mostrar todos os códigos
                </button>
              )}
            </div>
            <div className="history-search">
              <input
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Pesquisar por código, nome ou número..."
              />
            </div>
            {(() => {
              const termo = historySearch.trim().toLowerCase();
              const registros = usageHistory
                .filter((h) => !historyCodeFilter || String(h.codigo || "").toLowerCase() === historyCodeFilter.toLowerCase())
                .filter((h) => !termo ||
                  String(h.codigo || "").toLowerCase().includes(termo) ||
                  String(h.nome || "").toLowerCase().includes(termo) ||
                  String(h.numero || "").toLowerCase().includes(termo))
                .slice()
                .sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
              return registros.length ? (
                <div className="history-list">
                  {registros.map((h) => (
                    <article className="history-entry" key={h.id}>
                      <div className="history-entry-main">
                        <strong>{h.codigo || "Sem código"}</strong>
                        <span>Macacão nº {h.numero || "—"} · Tamanho {h.tamanho || "—"}</span>
                      </div>
                      <div className="history-entry-person">
                        <strong>{h.nome}</strong>
                        <span>{h.data ? new Date(`${h.data}T00:00:00`).toLocaleDateString("pt-BR") : "Data não informada"}</span>
                      </div>
                      <button
                        type="button"
                        className="history-delete"
                        onClick={() => removeUsageRecord(h.id)}
                        title="Excluir somente este registro"
                        aria-label={`Excluir registro de ${h.nome || "usuário"}, código ${h.codigo || "sem código"}`}
                        style={{
                          border: "none",
                          borderRadius: "8px",
                          padding: "8px 10px",
                          background: "#fee2e2",
                          color: "#b91c1c",
                          cursor: "pointer",
                          fontSize: "16px",
                          flexShrink: 0,
                        }}
                      >
                        🗑️
                      </button>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <div className="empty-icon">🕘</div>
                  <h3>Nenhum registro encontrado</h3>
                  <p>Os novos usos serão registrados quando um macacão for colocado em uso e salvo com o nome da pessoa.</p>
                </div>
              );
            })()}
          </section>
        )}
      </div>

      {/* =====================================================
          MODAL DE PDF
      ===================================================== */}

      {showPDFModal && (
        <div
          className="modal-overlay"
          onClick={() =>
            !pdfLoading &&
            setShowPDFModal(false)
          }
        >
          <div
            className="pdf-modal"
            onClick={(e) =>
              e.stopPropagation()
            }
          >
            <div className="modal-icon">
              📄
            </div>

            <h2>
              Gerar relatório PDF
            </h2>

            <p>
              Escolha qual parte do sistema
              você deseja colocar no relatório.
            </p>

            <div className="pdf-options">
              <button
                onClick={() =>
                  gerarPDF("estoque")
                }
              >
                <span>📦</span>
                <div>
                  <strong>
                    Estoque
                  </strong>
                  <small>
                    {count.estoque} macacões
                  </small>
                </div>
              </button>

              <button
                onClick={() =>
                  gerarPDF("lavagem")
                }
              >
                <span>🧺</span>
                <div>
                  <strong>
                    Lavagem
                  </strong>
                  <small>
                    {count.lavagem} macacões
                  </small>
                </div>
              </button>

              <button
                onClick={() =>
                  gerarPDF("uso")
                }
              >
                <span>👤</span>
                <div>
                  <strong>
                    Em Uso
                  </strong>
                  <small>
                    {count.uso} macacões
                  </small>
                </div>
              </button>

              <button
                onClick={() =>
                  gerarPDF("perdidos")
                }
              >
                <span>⚠️</span>
                <div>
                  <strong>
                    Perdidos
                  </strong>
                  <small>
                    {count.perdidos} macacões
                  </small>
                </div>
              </button>

              <button
                onClick={() => gerarPDF("historico")}
              >
                <span>🕘</span>
                <div>
                  <strong>Histórico de uso</strong>
                  <small>{usageHistory.length} registros</small>
                </div>
              </button>

              <button
                className="pdf-all"
                onClick={() =>
                  gerarPDF("todos")
                }
              >
                <span>📋</span>
                <div>
                  <strong>
                    Todos
                  </strong>
                  <small>
                    Relatório completo
                  </small>
                </div>
              </button>
            </div>

            <button
              className="modal-cancel"
              onClick={() =>
                setShowPDFModal(false)
              }
              disabled={pdfLoading}
            >
              Cancelar
            </button>

            {pdfLoading && (
              <div className="pdf-loading">
                Gerando relatório...
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================
          SCANNER
      ===================================================== */}

      {scanning && (
        <div className="camera">
          <div className="scanner-card">
            <Scanner onScan={handleScan} />

            <button
              className="scanner-close"
              onClick={() =>
                setScanning(false)
              }
            >
              Fechar scanner
            </button>
          </div>
        </div>
      )}
    </div>
  );
}