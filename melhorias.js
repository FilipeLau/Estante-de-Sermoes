(() => {
const iniciar = () => {
  const app = window.app, $ = (id) => document.getElementById(id);
  const esc = (s) => app.escapeHtml(s || '');
  const inicio = window.splashInicio || Date.now();

  // 1. Abertura: sai quando o login for resolvido, após no mínimo 1 s
  const fechar = () => setTimeout(() => $('splash')?.classList.add('sai'), Math.max(0, 1000 - (Date.now() - inicio)));
  for (const nome of ['_showAuthScreen', '_hideAuthScreen']) {
    const original = app[nome].bind(app);
    app[nome] = () => { original(); fechar(); };
  }
  setTimeout(fechar, 6000);

  // 5. Tema
  const botaoTema = $('temaBtn');
  const icone = () => botaoTema.innerHTML = `<i class="fa-solid fa-${document.documentElement.classList.contains('dark') ? 'sun' : 'moon'}"></i>`;
  botaoTema.onclick = () => {
    const escuro = document.documentElement.classList.toggle('dark');
    localStorage.setItem('tema', escuro ? 'dark' : 'light');
    icone();
  };
  icone();

  // 2. Ordenação pelos títulos das colunas: crescente, decrescente, sem ordem
  let ordem = null;
  const chaves = [
    (s) => s.title || '',
    (s) => (s.tags || []).join(', '),
    (s) => s.status || '',
    (s) => app.getLastPreaching(s)?.date || ''
  ];
  const filtrar = app.getFilteredSermons.bind(app);
  app.getFilteredSermons = () => {
    const lista = filtrar();
    if (app.state.viewMode !== 'list' || !ordem) return lista;
    return [...lista].sort((a, b) => ordem.dir * chaves[ordem.col](a).localeCompare(chaves[ordem.col](b), 'pt-BR'));
  };
  const desenhar = app.renderSermons.bind(app);
  app.renderSermons = () => {
    desenhar();
    document.querySelectorAll('#sermonsContainer th').forEach((th, col) => {
      if (col > 3) return;
      const seta = ordem?.col === col ? (ordem.dir === 1 ? ' ▲' : ' ▼') : ' ↕';
      th.innerHTML = `<button type="button">${th.textContent.trim()}${seta}</button>`;
      th.firstChild.onclick = () => {
        ordem = ordem?.col !== col ? { col, dir: 1 } : ordem.dir === 1 ? { col, dir: -1 } : null;
        app.renderSermons();
      };
    });
  };

  const janela = (classe) => {
    const d = document.createElement('dialog');
    d.className = 'mx ' + classe;
    document.body.append(d);
    return d;
  };

  // 4. Leitor somente leitura
  const leitor = janela('leitor');
  const ler = (s) => {
    const id = s.driveFileId || app._extractDriveFileId(s.driveUrl || '');
    leitor.innerHTML = `<div class="topo"><div><h2>${esc(s.title)}</h2><small>${esc(s.scripture)}</small></div><button class="bt">Fechar</button></div>` +
      (id && navigator.onLine
        ? `<iframe title="Esboço" src="https://drive.google.com/file/d/${encodeURIComponent(id)}/preview"></iframe>`
        : `<p style="white-space:pre-wrap;line-height:1.7">${esc(s.summary) || 'Sem resumo cadastrado.'}</p><small>${id ? 'Sem internet: mostrando o resumo.' : 'Vincule um arquivo do Drive para ler o esboço completo aqui.'}</small>`);
    leitor.querySelector('button').onclick = () => { leitor.close(); leitor.innerHTML = ''; };
    leitor.showModal();
  };
  const detalhe = app.openDetailModal.bind(app);
  app.openDetailModal = (id) => {
    detalhe(id);
    const s = app.repo.getById(id);
    if (!s) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'bt p'; b.style.marginRight = '8px';
    b.textContent = 'Ler esboço';
    b.onclick = () => ler(s);
    $('detailDriveContainer').prepend(b);
  };

  // 3. Agenda
  const agenda = janela('');
  let itens = [], dono, parar;
  const nuvem = () => app.repo.mode === 'cloud' && app.repo.userId;
  const docAgenda = () => firebase.firestore().collection('users').doc(app.repo.userId).collection('config').doc('agenda');
  const conectar = () => {
    const atual = nuvem() || 'local';
    if (atual === dono) return;
    parar?.(); parar = null; dono = atual; itens = [];
    if (nuvem()) parar = docAgenda().onSnapshot((d) => { itens = d.data()?.items || []; if (agenda.open) listar(); });
    else itens = JSON.parse(localStorage.getItem('estante_agenda') || '[]');
  };
  const salvar = () => {
    if (nuvem()) docAgenda().set({ items: itens }).catch(() => app.showToast('Erro ao salvar a agenda.', 'error'));
    else localStorage.setItem('estante_agenda', JSON.stringify(itens));
    listar();
  };
  const hoje = () => new Date().toLocaleDateString('en-CA');
  const registrar = (e) => {
    app.repo.addPreachingLog(e.sermonId, { date: e.date, location: e.location, notes: '' })
      .then(() => { app.renderAll(); listar(); });
  };
  const listar = () => {
    const sermoes = app.repo.getAll();
    const titulo = (id) => sermoes.find((s) => s.id === id)?.title;
    const marcados = itens.map((e) => ({ ...e, meu: true }));
    const historico = sermoes.flatMap((s) => (s.preachingHistory || []).map((l) => ({ ...l, sermonId: s.id })));
    const todos = [...marcados, ...historico];
    const linha = (e) => `<div class="item"><div><strong>${app.formatDateBR(e.date)} · ${esc(e.location)}</strong><small>${esc(titulo(e.sermonId) || 'Sem esboço definido')}</small></div><div>${
      e.meu && e.sermonId && e.date <= hoje() ? `<button class="bt" data-ok="${e.id}">Já preguei</button> ` : ''}${
      e.meu ? `<button class="bt" data-del="${e.id}" aria-label="Excluir">✕</button>` : ''}</div></div>`;
    const bloco = (nome, l) => `<h3 style="font-weight:600;margin:16px 0 4px">${nome}</h3>${l.map(linha).join('') || '<small>Nada por aqui ainda.</small>'}`;
    agenda.querySelector('#agLista').innerHTML =
      bloco('Próximas', todos.filter((e) => e.date >= hoje()).sort((a, b) => a.date.localeCompare(b.date))) +
      bloco('Anteriores', todos.filter((e) => e.date < hoje()).sort((a, b) => b.date.localeCompare(a.date)));
    agenda.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => {
      if (confirm('Excluir este compromisso?')) { itens = itens.filter((e) => e.id !== b.dataset.del); salvar(); }
    });
    agenda.querySelectorAll('[data-ok]').forEach((b) => b.onclick = () => {
      const e = itens.find((x) => x.id === b.dataset.ok);
      itens = itens.filter((x) => x !== e);
      registrar(e); salvar();
    });
  };
  $('agendaBtn').onclick = () => {
    conectar();
    agenda.innerHTML = `<div class="topo"><h2>Agenda de pregações</h2><button type="button" class="bt" id="agFechar">Fechar</button></div>
      <form class="ag"><input type="date" name="date" required aria-label="Data"><input name="location" required placeholder="Local ou igreja">
      <select name="sermonId" aria-label="Esboço"><option value="">Esboço a definir</option>${app.repo.getAll().map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join('')}</select>
      <button class="bt p">Marcar pregação</button></form><div id="agLista"></div>`;
    agenda.querySelector('#agFechar').onclick = () => agenda.close();
    agenda.querySelector('form').onsubmit = (ev) => {
      ev.preventDefault();
      const e = Object.fromEntries(new FormData(ev.target));
      ev.target.reset();
      // data passada com esboço vai direto para o histórico dele
      if (e.sermonId && e.date < hoje()) return registrar(e);
      itens.push({ ...e, id: 'ag-' + Date.now() }); salvar();
    };
    listar();
    agenda.showModal();
  };
};
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', iniciar) : iniciar();
})();
