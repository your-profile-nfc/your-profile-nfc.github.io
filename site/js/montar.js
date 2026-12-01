// Número que recebe os pedidos
const WHATSAPP_PEDIDOS = "5515998201818";

const form = document.getElementById("form");
const tela = document.getElementById("tela");
let fotoPerfilUrl = "";   // URL local, só para a prévia

// ---------- Upload (Cloudinary, upload não assinado) ----------
// Público por natureza: o preset só permite enviar jpg/png/webp para a pasta "pedidos".
const CLOUDINARY_CLOUD = "yourprofilenfc";
const CLOUDINARY_PRESET = "pedidos_portfolio";
const TIPOS_ACEITOS = ["image/jpeg", "image/png", "image/webp"];
const TAMANHO_MAX_MB = 5;
const MAX_FOTOS_TRABALHOS = 8;

// estado dos envios
const fotoPerfil = { url: "", enviando: false };
let fotosTrabalhos = [];   // { id, previa, url, progresso, enviando, erro }
let proximoId = 1;

const FONTES = {
  moderna:  { titulo: "'Sora', sans-serif",               corpo: "'Manrope', sans-serif",   nome: "Moderna" },
  elegante: { titulo: "'Cormorant Garamond', serif",       corpo: "'Manrope', sans-serif",   nome: "Elegante" },
  tech:     { titulo: "'JetBrains Mono', monospace",       corpo: "'Manrope', sans-serif",   nome: "Tech" },
  amigavel: { titulo: "'Quicksand', sans-serif",           corpo: "'Quicksand', sans-serif", nome: "Amigável" }
};
const TIPOS = { padrao: "Padrão", dev: "Desenvolvedor", servicos: "Profissional com agenda", vitrine: "Vitrine" };

// ---------- utilidades ----------
function esc(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function iniciais(nome) {
  return (nome || "?").trim().split(/\s+/).slice(0, 2).map(p => p[0]).join("").toUpperCase();
}
// Luminância para escolher texto claro ou escuro
function eClara(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 150;
}
function misturar(hex, alvo, peso) {
  const a = parseInt(hex.slice(1), 16), b = parseInt(alvo.slice(1), 16);
  const c = [16, 8, 0].map(s => Math.round(((a >> s) & 255) * (1 - peso) + ((b >> s) & 255) * peso));
  return "#" + c.map(v => v.toString(16).padStart(2, "0")).join("");
}

// ---------- máscaras ----------
// (15) 99999-9999 ou (15) 3333-3333
function mascaraTelefone(valor) {
  const n = valor.replace(/\D/g, "").slice(0, 11);
  if (n.length <= 2) return n.length ? `(${n}` : "";
  if (n.length <= 6) return `(${n.slice(0, 2)}) ${n.slice(2)}`;
  if (n.length <= 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
}
// digita só números: 4000 -> 40,00 ; 150000 -> 1.500,00
function mascaraValor(valor) {
  const n = valor.replace(/\D/g, "").replace(/^0+/, "").slice(0, 8);
  if (!n) return "";
  const centavos = n.padStart(3, "0");
  const reais = centavos.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${reais},${centavos.slice(-2)}`;
}
// preenche os selects de horário de 30 em 30 minutos
function preencherHoras(select) {
  for (let h = 5; h <= 23; h++) {
    for (const m of ["00", "30"]) {
      const hora = `${String(h).padStart(2, "0")}:${m}`;
      select.add(new Option(hora, hora, false, hora === select.dataset.padrao));
    }
  }
}
function horaCurta(hora) {
  // 09:00 -> 9h ; 13:30 -> 13h30
  const [h, m] = hora.split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
}

// ---------- upload ----------
function validarArquivo(arquivo) {
  if (!TIPOS_ACEITOS.includes(arquivo.type)) return "formato não aceito (use JPG, PNG ou WEBP)";
  if (arquivo.size > TAMANHO_MAX_MB * 1024 * 1024) return `maior que ${TAMANHO_MAX_MB} MB`;
  return "";
}

// envia um arquivo e chama aoProgredir(0..100); devolve a URL segura
function enviarParaCloudinary(arquivo, aoProgredir) {
  return new Promise((resolve, reject) => {
    const dados = new FormData();
    dados.append("file", arquivo);
    dados.append("upload_preset", CLOUDINARY_PRESET);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/image/upload`);
    xhr.upload.addEventListener("progress", e => {
      if (e.lengthComputable) aoProgredir(Math.round((e.loaded / e.total) * 100));
    });
    xhr.addEventListener("load", () => {
      let resposta = {};
      try { resposta = JSON.parse(xhr.responseText); } catch (e) { /* resposta inválida */ }
      if (xhr.status === 200 && resposta.secure_url) resolve(resposta.secure_url);
      else reject(new Error(resposta.error?.message || `erro ${xhr.status}`));
    });
    xhr.addEventListener("error", () => reject(new Error("falha de conexão")));
    xhr.send(dados);
  });
}

function uploadsEmAndamento() {
  return fotoPerfil.enviando || fotosTrabalhos.some(f => f.enviando);
}

// desenha a lista de fotos dos trabalhos (texto via textContent, nunca innerHTML)
function desenharListaFotos() {
  const lista = document.getElementById("listaFotos");
  lista.replaceChildren();
  fotosTrabalhos.forEach(foto => {
    const li = document.createElement("li");

    const img = document.createElement("img");
    img.src = foto.previa;
    img.alt = "";
    li.appendChild(img);

    const barra = document.createElement("div");
    barra.className = "barra-prog";
    const preenchido = document.createElement("i");
    preenchido.style.width = (foto.url ? 100 : foto.progresso) + "%";
    barra.appendChild(preenchido);
    li.appendChild(barra);

    const estado = document.createElement("span");
    estado.className = "estado" + (foto.url ? " ok" : foto.erro ? " falha" : "");
    estado.textContent = foto.url ? "Enviada" : foto.erro ? foto.erro : `Enviando ${foto.progresso}%`;
    li.appendChild(estado);

    const tirar = document.createElement("button");
    tirar.type = "button";
    tirar.className = "tirar";
    tirar.setAttribute("aria-label", "Remover foto");
    tirar.textContent = "×";
    tirar.addEventListener("click", () => {
      URL.revokeObjectURL(foto.previa);
      fotosTrabalhos = fotosTrabalhos.filter(f => f.id !== foto.id);
      desenharListaFotos();
    });
    li.appendChild(tirar);

    lista.appendChild(li);
  });
}

// ---------- listas ----------
function adicionarItem(lista, valores = {}) {
  const tpl = document.getElementById("tpl-" + lista).content.cloneNode(true);
  const item = tpl.querySelector(".item");
  // só preenche o que veio; selects mantêm a opção padrão (ex.: "min")
  item.querySelectorAll("[data-f]").forEach(inp => {
    if (valores[inp.dataset.f] !== undefined) inp.value = valores[inp.dataset.f];
  });
  document.getElementById("lista-" + lista).appendChild(item);
}
function lerLista(lista) {
  return [...document.querySelectorAll("#lista-" + lista + " .item")].map(item => {
    const obj = {};
    item.querySelectorAll("[data-f]").forEach(inp => { obj[inp.dataset.f] = inp.value.trim(); });
    return obj;
  }).filter(obj => obj.titulo);
}

function lerServicos() {
  return lerLista("servicos").map(s => ({
    titulo: s.titulo,
    preco: s.preco ? `R$ ${s.preco}` : "",
    duracao: s.duracao ? `${s.duracao} ${s.unidade}` : ""
  }));
}
function lerProdutos() {
  return lerLista("produtos").map(p => ({
    titulo: p.titulo,
    preco: p.preco ? `R$ ${p.preco}` : "",
    descricao: p.descricao
  }));
}
function montarHorario(f) {
  let texto = `${f.get("dias")} ${horaCurta(f.get("abre"))}–${horaCurta(f.get("fecha"))}`;
  if (f.get("temSabado")) texto += ` · Sáb ${horaCurta(f.get("abreSab"))}–${horaCurta(f.get("fechaSab"))}`;
  return texto;
}

// ---------- leitura do formulário ----------
function lerFormulario() {
  const f = new FormData(form);
  return {
    tipo: f.get("tipo"),
    corPrincipal: f.get("corPrincipal"),
    corSecundaria: f.get("corSecundaria"),
    corTerciaria: f.get("corTerciaria"),
    fonte: f.get("fonte"),
    nome: f.get("nome").trim(),
    titulo: f.get("titulo").trim(),
    bio: f.get("bio").trim(),
    whatsapp: f.get("whatsapp").trim(),
    instagram: f.get("instagram").trim(),
    email: f.get("email").trim(),
    cidade: f.get("cidade").trim(),
    github: f.get("github").trim(),
    linkedin: f.get("linkedin").trim(),
    sobre: f.get("sobre").trim(),
    cv: f.get("cv").trim(),
    stack: f.get("stack").split(",").map(s => s.trim()).filter(Boolean),
    horarios: montarHorario(f),
    endereco: f.get("endereco").trim(),
    agenda: f.get("agenda").trim(),
    entrega: f.getAll("entrega"),
    pagamento: f.getAll("pagamento"),
    videos: f.get("videos").split("\n").map(s => s.trim()).filter(Boolean),
    projetos: lerLista("projetos"),
    devprojetos: lerLista("devprojetos"),
    servicos: lerServicos(),
    produtos: lerProdutos()
  };
}

// ---------- prévia: partes comuns ----------
function topo(d) {
  const foto = fotoPerfilUrl ? `style="background-image:url('${fotoPerfilUrl}')"` : "";
  return `
    <div class="av" ${foto}>${fotoPerfilUrl ? "" : esc(iniciais(d.nome))}</div>
    <h1 class="titulo nome">${esc(d.nome || "Seu Nome")}</h1>
    <p class="sub muted">${esc(d.titulo || "Sua profissão")}</p>
    ${d.bio ? `<p class="bio">${esc(d.bio)}</p>` : ""}`;
}
function botoesContato(d) {
  return `
    ${d.instagram ? `<div class="btn"><span>Instagram</span><span class="muted">${esc(d.instagram)}</span></div>` : ""}
    <div class="btn"><span>WhatsApp</span><span class="muted">↗</span></div>
    ${d.email ? `<div class="btn"><span>E-mail</span><span class="muted">↗</span></div>` : ""}`;
}
function videos(d) {
  if (!d.videos.length) return "";
  return `<h2 class="sec">Vídeos</h2>` + d.videos.slice(0, 3).map(() => `<div class="video">▶</div>`).join("");
}
function rodape(d) {
  return `<p class="rodape muted">${esc(d.cidade || "Sua cidade")}</p>`;
}

// ---------- prévia: um layout por tipo ----------
function renderPadrao(d) {
  const projetos = d.projetos.length ? d.projetos : [{ titulo: "Seu projeto", descricao: "Descrição do trabalho" }];
  return `${topo(d)}<div class="barra"></div>
    <div class="btn forte"><span>Ver projetos</span><span>→</span></div>
    ${botoesContato(d)}
    <h2 class="sec">Projetos</h2>
    ${projetos.map(p => `<div class="cartao"><div class="capa">foto</div><b>${esc(p.titulo)}</b>${p.descricao ? `<p class="muted">${esc(p.descricao)}</p>` : ""}</div>`).join("")}
    ${videos(d)}${rodape(d)}`;
}

function renderDev(d) {
  const projetos = d.devprojetos.length ? d.devprojetos : [{ titulo: "Meu projeto", tecs: "React, Node" }];
  const habilidades = d.stack.length ? d.stack : ["HTML", "CSS", "JavaScript", "React", "Node", "SQL"];
  const foto = fotoPerfilUrl ? `style="background-image:url('${fotoPerfilUrl}')"` : "";
  const primeiroNome = (d.nome || "Seu Nome").split(" ")[0];
  return `
    <div class="dev-barra"><span>☰</span><b class="titulo">Portfólio</b><span class="dev-toggle"><i></i></span></div>
    <div class="dev-foto" ${foto}>${fotoPerfilUrl ? "" : esc(iniciais(d.nome))}</div>
    <p class="dev-ola titulo">Olá, eu sou</p>
    <h1 class="dev-nome titulo">${esc(d.nome || "Seu Nome")}</h1>
    <p class="muted" style="margin-top:4px">${esc(d.titulo || "Desenvolvedor")}</p>
    <div class="dev-botoes">
      ${d.cv ? `<span class="dev-b forte">Download CV</span>` : ""}
      <span class="dev-b">Entrar em contato</span>
    </div>

    <h2 class="dev-sec titulo">Sobre mim</h2>
    <p class="muted" style="text-align:center">${esc(d.sobre || d.bio || `Escreva aqui um pouco sobre você, ${primeiroNome}.`)}</p>

    <h2 class="dev-sec titulo">Habilidades</h2>
    <div class="dev-skills">${habilidades.map(h => `<span class="dev-skill">${esc(h)}</span>`).join("")}</div>

    <h2 class="dev-sec titulo">Projetos</h2>
    <p class="dev-sub titulo">Destaques</p>
    ${projetos.map(p => `
      <div class="dev-proj">
        <div class="dev-proj-capa"><b class="titulo">${esc(p.titulo)}</b>${p.tecs ? `<small>${esc(p.tecs)}</small>` : ""}</div>
        ${p.descricao ? `<p class="muted">${esc(p.descricao)}</p>` : ""}
        <div class="dev-links">${p.link ? "<span>Acessar projeto</span>" : ""}${p.repo ? "<span>Repositório</span>" : ""}</div>
      </div>`).join("")}

    <h2 class="dev-sec titulo">Contatos</h2>
    ${d.email ? `<div class="btn"><span>E-mail</span><span class="muted">${esc(d.email)}</span></div>` : ""}
    <div class="btn"><span>WhatsApp</span><span class="muted">↗</span></div>
    ${d.linkedin ? `<div class="btn"><span>LinkedIn</span><span class="muted">↗</span></div>` : ""}
    ${d.github ? `<div class="btn"><span>GitHub</span><span class="muted">↗</span></div>` : ""}
    ${videos(d)}${rodape(d)}`;
}

function renderAgenda(d) {
  const servicos = d.servicos.length ? d.servicos : [{ titulo: "Seu serviço", preco: "R$ 00", duracao: "30 min" }];
  return `
    <h2 class="sec">Agenda</h2>
    <div class="cartao">${servicos.map(s => `
      <div class="linha-serv"><div><b>${esc(s.titulo)}</b>${s.duracao ? `<small class="muted">${esc(s.duracao)}</small>` : ""}</div><span class="preco">${esc(s.preco)}</span></div>`).join("")}
      ${d.horarios ? `<p class="muted" style="margin-top:10px">${esc(d.horarios)}</p>` : ""}
      ${d.endereco ? `<p class="muted" style="margin-top:4px">${esc(d.endereco)}</p>` : ""}
    </div>
    <div class="btn forte"><span>Agendar horário</span><span>→</span></div>`;
}

// Profissional com agenda = Padrão + seção de agenda
function renderServicos(d) {
  const projetos = d.projetos.length ? d.projetos : [{ titulo: "Seu trabalho", descricao: "Descrição" }];
  return `${topo(d)}<div class="barra"></div>
    <div class="btn forte"><span>Agendar horário</span><span>→</span></div>
    ${botoesContato(d)}
    ${renderAgenda(d)}
    <h2 class="sec">Trabalhos</h2>
    ${projetos.map(p => `<div class="cartao"><div class="capa">foto</div><b>${esc(p.titulo)}</b>${p.descricao ? `<p class="muted">${esc(p.descricao)}</p>` : ""}</div>`).join("")}
    ${videos(d)}${rodape(d)}`;
}

function renderVitrine(d) {
  const produtos = d.produtos.length ? d.produtos : [{ titulo: "Produto", preco: "R$ 00" }, { titulo: "Produto", preco: "R$ 00" }];
  return `${topo(d)}<div class="barra"></div>
    ${botoesContato(d)}
    <h2 class="sec">Produtos</h2>
    <div class="grade">${produtos.map(p => `
      <div class="prod"><div class="capa">foto</div><div class="txt"><b>${esc(p.titulo)}</b><span class="preco">${esc(p.preco)}</span><span class="pedir">Pedir</span></div></div>`).join("")}
    </div>
    ${(d.entrega.length || d.pagamento.length) ? `<div class="cartao" style="margin-top:14px">
      ${d.entrega.length ? `<p><strong>Receba:</strong> <span class="muted">${esc(d.entrega.join(" ou "))}</span></p>` : ""}
      ${d.pagamento.length ? `<p style="margin-top:4px"><strong>Pagamento:</strong> <span class="muted">${esc(d.pagamento.join(", "))}</span></p>` : ""}
    </div>` : ""}
    ${videos(d)}${rodape(d)}`;
}

function render() {
  const d = lerFormulario();

  // mostra só os campos do tipo escolhido
  document.querySelectorAll(".so-tipo").forEach(el => el.classList.toggle("ativo", el.dataset.tipo.split(" ").includes(d.tipo)));

  // cores derivadas
  const fundoClaro = eClara(d.corSecundaria);
  const texto = fundoClaro ? "#16141f" : "#f4f4f7";
  const vars = {
    "--p-principal": d.corPrincipal,
    "--p-sobre-principal": eClara(d.corPrincipal) ? "#16141f" : "#ffffff",
    "--p-principal-txt": d.corPrincipal,
    "--p-fundo": d.corSecundaria,
    "--p-detalhe": d.corTerciaria,
    "--p-texto": texto,
    "--p-muted": misturar(texto, d.corSecundaria, .4),
    "--p-cartao": misturar(d.corSecundaria, fundoClaro ? "#000000" : "#ffffff", .05),
    "--p-linha": misturar(d.corSecundaria, fundoClaro ? "#000000" : "#ffffff", .12),
    "--p-fonte-titulo": FONTES[d.fonte].titulo,
    "--p-fonte-corpo": FONTES[d.fonte].corpo
  };
  const estilo = Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";");

  let html = "";
  if (d.tipo === "padrao") html = renderPadrao(d);
  if (d.tipo === "dev") html = renderDev(d);
  if (d.tipo === "servicos") html = renderServicos(d);
  if (d.tipo === "vitrine") html = renderVitrine(d);

  tela.innerHTML = `<div class="site" style="${estilo}">${html}</div>`;
}

// ---------- mensagem do WhatsApp ----------
function montarMensagem(d) {
  const l = [];
  l.push("*Novo pedido de portfólio – YourProfile NFC*", "");
  l.push(`*Tipo:* ${TIPOS[d.tipo]}`);
  l.push(`*Cores:* principal ${d.corPrincipal} · fundo ${d.corSecundaria} · detalhes ${d.corTerciaria}`);
  l.push(`*Fonte:* ${FONTES[d.fonte].nome}`, "");
  l.push("*Dados*");
  l.push(`Nome: ${d.nome}`, `Profissão: ${d.titulo}`);
  if (d.bio) l.push(`Frase: ${d.bio}`);
  l.push(`WhatsApp: ${d.whatsapp}`);
  if (d.instagram) l.push(`Instagram: ${d.instagram}`);
  if (d.email) l.push(`E-mail: ${d.email}`);
  if (d.cidade) l.push(`Cidade: ${d.cidade}`);

  if ((d.tipo === "padrao" || d.tipo === "servicos") && d.projetos.length) {
    l.push("", "*Projetos*");
    d.projetos.forEach((p, i) => l.push(`${i + 1}. ${p.titulo}${p.descricao ? " – " + p.descricao : ""}`));
  }
  if (d.tipo === "dev") {
    l.push("", "*Dev*");
    if (d.github) l.push(`GitHub: ${d.github}`);
    if (d.linkedin) l.push(`LinkedIn: ${d.linkedin}`);
    if (d.sobre) l.push(`Sobre: ${d.sobre}`);
    if (d.stack.length) l.push(`Habilidades: ${d.stack.join(", ")}`);
    if (d.cv) l.push(`CV: ${d.cv}`);
    d.devprojetos.forEach((p, i) => {
      l.push(`${i + 1}. ${p.titulo}${p.tecs ? " [" + p.tecs + "]" : ""}${p.descricao ? " – " + p.descricao : ""}`);
      if (p.link) l.push(`   Site: ${p.link}`);
      if (p.repo) l.push(`   Repo: ${p.repo}`);
    });
  }
  if (d.tipo === "servicos") {
    l.push("", "*Agenda / Serviços*");
    d.servicos.forEach((s, i) => l.push(`${i + 1}. ${s.titulo}${s.preco ? " – " + s.preco : ""}${s.duracao ? " (" + s.duracao + ")" : ""}`));
    l.push(`Horário: ${d.horarios}`);
    if (d.endereco) l.push(`Endereço: ${d.endereco}`);
    l.push(`Agendamento: ${d.agenda || "pelo WhatsApp"}`);
  }
  if (d.tipo === "vitrine") {
    l.push("", "*Produtos*");
    d.produtos.forEach((p, i) => l.push(`${i + 1}. ${p.titulo}${p.preco ? " – " + p.preco : ""}${p.descricao ? " – " + p.descricao : ""}`));
    if (d.entrega.length) l.push(`Recebimento: ${d.entrega.join(", ")}`);
    if (d.pagamento.length) l.push(`Pagamento: ${d.pagamento.join(", ")}`);
  }
  if (d.videos.length) {
    l.push("", "*Vídeos*");
    d.videos.forEach(v => l.push(v));
  }
  const fotosOk = fotosTrabalhos.filter(f => f.url);
  if (fotoPerfil.url || fotosOk.length) {
    l.push("", "*Fotos*");
    if (fotoPerfil.url) l.push(`Perfil: ${fotoPerfil.url}`);
    fotosOk.forEach((f, i) => l.push(`${i + 1}. ${f.url}`));
  } else {
    l.push("", "Vou enviar a foto de perfil e as fotos aqui na conversa.");
  }
  return l.join("\n");
}

// ---------- eventos ----------
// máscaras (inclusive nas linhas adicionadas depois)
form.addEventListener("input", e => {
  if (e.target.classList.contains("js-tel")) e.target.value = mascaraTelefone(e.target.value);
  if (e.target.classList.contains("js-valor")) e.target.value = mascaraValor(e.target.value);
});
form.addEventListener("input", render);

document.querySelectorAll(".js-horas").forEach(preencherHoras);
document.getElementById("temSabado").addEventListener("change", e => {
  document.getElementById("horarioSabado").hidden = !e.target.checked;
});
form.addEventListener("change", render);

document.querySelectorAll(".add").forEach(btn =>
  btn.addEventListener("click", () => { adicionarItem(btn.dataset.add); render(); }));

document.querySelector(".layout").addEventListener("click", e => {
  if (e.target.classList.contains("remover")) { e.target.closest(".item").remove(); render(); }
});

document.getElementById("paletas").addEventListener("click", e => {
  const btn = e.target.closest(".paleta");
  if (!btn) return;
  const [p, s, t] = btn.dataset.c.split(",");
  form.corPrincipal.value = p; form.corSecundaria.value = s; form.corTerciaria.value = t;
  render();
});

// foto de perfil: prévia local + envio
document.getElementById("foto").addEventListener("change", async e => {
  const arquivo = e.target.files[0];
  const status = document.getElementById("statusPerfil");
  status.className = "status-upload";
  fotoPerfil.url = "";
  if (fotoPerfilUrl) URL.revokeObjectURL(fotoPerfilUrl);
  fotoPerfilUrl = "";
  document.getElementById("mini").style.backgroundImage = "";
  render();
  if (!arquivo) { status.textContent = ""; return; }

  const problema = validarArquivo(arquivo);
  if (problema) {
    status.textContent = `Não enviada: ${problema}.`;
    status.classList.add("falha");
    e.target.value = "";
    return;
  }

  fotoPerfilUrl = URL.createObjectURL(arquivo);
  document.getElementById("mini").style.backgroundImage = `url('${fotoPerfilUrl}')`;
  render();

  fotoPerfil.enviando = true;
  try {
    fotoPerfil.url = await enviarParaCloudinary(arquivo, p => { status.textContent = `Enviando ${p}%`; });
    status.textContent = "Foto enviada.";
    status.classList.add("ok");
  } catch (erro) {
    status.textContent = `Falha no envio: ${erro.message}. Tente de novo.`;
    status.classList.add("falha");
  } finally {
    fotoPerfil.enviando = false;
  }
});

// fotos dos trabalhos/produtos: várias de uma vez
document.getElementById("fotosTrabalhos").addEventListener("change", e => {
  const arquivos = [...e.target.files];
  e.target.value = "";   // permite escolher os mesmos arquivos de novo

  const vagas = MAX_FOTOS_TRABALHOS - fotosTrabalhos.length;
  if (arquivos.length > vagas) alert(`Você pode enviar até ${MAX_FOTOS_TRABALHOS} fotos. ${vagas > 0 ? `Só as primeiras ${vagas} serão enviadas.` : ""}`);

  arquivos.slice(0, Math.max(vagas, 0)).forEach(arquivo => {
    const problema = validarArquivo(arquivo);
    const foto = { id: proximoId++, previa: URL.createObjectURL(arquivo), url: "", progresso: 0, enviando: !problema, erro: problema ? `Não enviada: ${problema}` : "" };
    fotosTrabalhos.push(foto);
    if (problema) return;

    enviarParaCloudinary(arquivo, p => { foto.progresso = p; desenharListaFotos(); })
      .then(url => { foto.url = url; })
      .catch(erro => { foto.erro = `Falha: ${erro.message}`; })
      .finally(() => { foto.enviando = false; desenharListaFotos(); });
  });
  desenharListaFotos();
});

const previaCol = document.getElementById("previaCol");
document.getElementById("verPrevia").addEventListener("click", () => previaCol.classList.add("aberta"));
document.getElementById("fecharPrevia").addEventListener("click", () => previaCol.classList.remove("aberta"));

form.addEventListener("submit", e => {
  e.preventDefault();
  const d = lerFormulario();
  const erro = document.getElementById("erro");
  const digitosZap = d.whatsapp.replace(/\D/g, "").length;
  if (!d.nome || !d.titulo || digitosZap < 10) {
    erro.textContent = digitosZap && digitosZap < 10 ? "WhatsApp incompleto: coloque DDD + número." : "Preencha nome, profissão e WhatsApp.";
    erro.style.display = "block";
    return;
  }
  if (uploadsEmAndamento()) {
    erro.textContent = "Aguarde as fotos terminarem de enviar.";
    erro.style.display = "block";
    return;
  }
  const temFotos = fotoPerfil.url || fotosTrabalhos.some(f => f.url);
  if (temFotos && !document.getElementById("consentimento").checked) {
    erro.textContent = "Marque a autorização de uso das fotos.";
    erro.style.display = "block";
    return;
  }
  erro.style.display = "none";
  const url = `https://wa.me/${WHATSAPP_PEDIDOS}?text=${encodeURIComponent(montarMensagem(d))}`;
  window.open(url, "_blank", "noopener");
});

// começa com uma linha em cada lista
["projetos", "devprojetos", "servicos", "produtos"].forEach(l => adicionarItem(l));
render();
