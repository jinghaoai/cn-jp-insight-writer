(() => {
  'use strict';

  const STORAGE_KEYS = {
    settings: 'cnjp_writer_settings_v1',
    incidents: 'cnjp_writer_incidents_v1',
    history: 'cnjp_writer_history_v1',
    draft: 'cnjp_writer_draft_v1'
  };

  const FORMAT_META = {
    note: {
      label: 'note記事',
      guide: '読み物として自然な構成（導入→元記事の要点→日本事例との比較表・考察→現場目線の結び）。見出しは控えめで説得力のある日本語にし、段落ごとにリズムを変える。2,000〜3,000字程度。'
    },
    linkedin: {
      label: 'LinkedIn投稿',
      guide: 'スクロール中に目が止まる冒頭3行から入り、中国で起きた核心→日本事例との共通点→実務家としての短い一言で締める。900〜1,400字程度。過度なハッシュタグや絵文字は避ける（末尾に控えめなタグ3つまで）。'
    },
    x: {
      label: 'Xスレッド',
      guide: '1/〜の番号付きスレッド形式（全5〜7投稿、各140字目安）。専門用語をかみ砕き、事実と自分の実感をバランスよく分ける。'
    },
    brief: {
      label: '社内・勉強会メモ',
      guide: '金融機関や事業会社の経営層・DX/リスク担当が5分で要点をつかめる構成（概要→構造の要点→日本での類似例→点検したい論点）。簡潔で誇張のないトーン。'
    },
    verbatim: {
      label: '全文合稿（文字起こし）',
      guide: '貼り付けた本文と画像内のテキストを1文字も改変せず正確に統合する。'
    }
  };

  const MATCH_THRESHOLD = 3;
  const MAX_AUTO_SELECTED = 5;

  const state = {
    settings: loadSettings(),
    incidents: loadIncidents(),
    history: loadHistory(),
    selectedIncidentIds: new Set(),
    aiSuggestedIncidents: [], // transient suggestions returned by Gemini (marked unverified)
    compareMode: 'auto', // 'auto' | 'ai-suggest' | 'manual'
    detectedTopics: [], // [{ id, label, score }]
    incidentMatchScores: new Map(), // id -> number
    activeCategoryFilter: 'すべて',
    incidentSearchQuery: '',
    images: [], // { id, name, mimeType, dataUrl, base64, caption, ocrText }
    format: 'note',
    activeTab: 'output',
    viewMode: 'preview',
    outputText: '',
    promptText: '',
    isBusy: false
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);
  const el = {
    modeIndicator: $('modeIndicator'),
    modeLabel: $('modeLabel'),
    articleTitle: $('articleTitle'),
    articleSource: $('articleSource'),
    articleBody: $('articleBody'),
    sourceCharCount: $('sourceCharCount'),
    wechatUrlBanner: $('wechatUrlBanner'),
    btnCleanWechatUrl: $('btnCleanWechatUrl'),
    btnClearInput: $('btnClearInput'),
    btnLoadSample: $('btnLoadSample'),

    imageDropzone: $('imageDropzone'),
    imageFileInput: $('imageFileInput'),
    imageList: $('imageList'),
    btnRunOcrAll: $('btnRunOcrAll'),
    ocrHint: $('ocrHint'),

    compareModeBar: $('compareModeBar'),
    topicStatusBar: $('topicStatusBar'),
    topicStatusText: $('topicStatusText'),
    detectedTopicChips: $('detectedTopicChips'),
    btnRematchIncidents: $('btnRematchIncidents'),
    aiSuggestBox: $('aiSuggestBox'),
    btnAiSuggestIncidents: $('btnAiSuggestIncidents'),
    aiSuggestNote: $('aiSuggestNote'),
    aiSuggestedList: $('aiSuggestedList'),
    incidentSearch: $('incidentSearch'),
    btnClearSelectedIncidents: $('btnClearSelectedIncidents'),
    incidentFilterChips: $('incidentFilterChips'),
    incidentList: $('incidentList'),
    optAllowAiExtraCases: $('optAllowAiExtraCases'),
    selectedIncidentsCount: $('selectedIncidentsCount'),
    btnToggleAddIncident: $('btnToggleAddIncident'),
    addIncidentForm: $('addIncidentForm'),
    btnCancelAddIncident: $('btnCancelAddIncident'),
    newIncYear: $('newIncYear'),
    newIncCategory: $('newIncCategory'),
    newIncTitle: $('newIncTitle'),
    newIncSummary: $('newIncSummary'),
    newIncParallel: $('newIncParallel'),
    newIncSource: $('newIncSource'),
    newIncKeywords: $('newIncKeywords'),

    formatGroup: $('formatGroup'),
    customAngle: $('customAngle'),
    optAntiAi: $('optAntiAi'),
    optFrontmatter: $('optFrontmatter'),
    optSources: $('optSources'),
    optGrounding: $('optGrounding'),

    btnPrimaryAction: $('btnPrimaryAction'),
    btnMakeVerbatim: $('btnMakeVerbatim'),
    btnBuildPromptOnly: $('btnBuildPromptOnly'),

    tabOutput: $('tabOutput'),
    tabPrompt: $('tabPrompt'),
    tabCompare: $('tabCompare'),
    paneOutput: $('paneOutput'),
    panePrompt: $('panePrompt'),
    paneCompare: $('paneCompare'),
    viewToggle: $('viewToggle'),
    btnViewPreview: $('btnViewPreview'),
    btnViewEdit: $('btnViewEdit'),
    statusProgress: $('statusProgress'),
    statusProgressText: $('statusProgressText'),

    outputCharCount: $('outputCharCount'),
    outputReadTime: $('outputReadTime'),
    clicheBadge: $('clicheBadge'),
    clicheDetails: $('clicheDetails'),
    outputPreview: $('outputPreview'),
    outputEditor: $('outputEditor'),
    promptEditor: $('promptEditor'),

    btnCopyMd: $('btnCopyMd'),
    btnCopyPlain: $('btnCopyPlain'),
    btnDownloadMd: $('btnDownloadMd'),
    btnSaveHistory: $('btnSaveHistory'),

    settingsOverlay: $('settingsOverlay'),
    btnOpenSettings: $('btnOpenSettings'),
    btnCloseSettings: $('btnCloseSettings'),
    geminiApiKey: $('geminiApiKey'),
    btnToggleKeyVis: $('btnToggleKeyVis'),
    geminiModel: $('geminiModel'),
    customModelWrap: $('customModelWrap'),
    geminiCustomModel: $('geminiCustomModel'),
    personaText: $('personaText'),
    bannedPhrasesText: $('bannedPhrasesText'),
    btnClearApiKey: $('btnClearApiKey'),
    btnSaveSettings: $('btnSaveSettings'),
    btnExportData: $('btnExportData'),
    importDataInput: $('importDataInput'),
    btnResetDefaults: $('btnResetDefaults'),

    historyOverlay: $('historyOverlay'),
    btnOpenHistory: $('btnOpenHistory'),
    btnCloseHistory: $('btnCloseHistory'),
    historyList: $('historyList'),
    btnClearHistory: $('btnClearHistory'),

    toast: $('toast')
  };

  let toastTimer = null;
  let rematchTimer = null;

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.remove('is-visible');
    }, 2600);
  }

  // Storage loaders/savers
  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.settings);
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        apiKey: parsed.apiKey || '',
        model: parsed.model || 'gemini-2.5-flash',
        customModel: parsed.customModel || '',
        persona: parsed.persona || window.DEFAULT_PERSONA,
        bannedPhrases: Array.isArray(parsed.bannedPhrases) && parsed.bannedPhrases.length
          ? parsed.bannedPhrases
          : [...window.DEFAULT_BANNED_PHRASES]
      };
    } catch {
      return {
        apiKey: '',
        model: 'gemini-2.5-flash',
        customModel: '',
        persona: window.DEFAULT_PERSONA,
        bannedPhrases: [...window.DEFAULT_BANNED_PHRASES]
      };
    }
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
  }

  // Enrich legacy saved default incidents with newly added topics/keywords without losing user edits or custom items
  function loadIncidents() {
    const defaultMap = new Map(window.DEFAULT_JAPAN_INCIDENTS.map((item) => [item.id, item]));
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.incidents);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((item) => {
          const def = defaultMap.get(item.id);
          return {
            ...item,
            topics: Array.isArray(item.topics) && item.topics.length ? item.topics : (def?.topics || []),
            keywords: Array.isArray(item.keywords) && item.keywords.length ? item.keywords : (def?.keywords || [])
          };
        });
      }
    } catch {
      // ignore
    }
    return window.DEFAULT_JAPAN_INCIDENTS.map((item) => ({ ...item }));
  }

  function saveIncidents() {
    localStorage.setItem(STORAGE_KEYS.incidents, JSON.stringify(state.incidents));
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.history);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveHistory() {
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(state.history.slice(0, 40)));
  }

  function saveDraft() {
    try {
      localStorage.setItem(STORAGE_KEYS.draft, JSON.stringify({
        title: el.articleTitle.value,
        source: el.articleSource.value,
        body: el.articleBody.value,
        customAngle: el.customAngle.value,
        format: state.format,
        compareMode: state.compareMode,
        allowAiExtraCases: el.optAllowAiExtraCases.checked
      }));
    } catch {
      // quota ignore
    }
  }

  function restoreDraft() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.draft);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.title) el.articleTitle.value = d.title;
      if (d.source) el.articleSource.value = d.source;
      if (d.body) el.articleBody.value = d.body;
      if (d.customAngle) el.customAngle.value = d.customAngle;
      if (d.format && FORMAT_META[d.format]) {
        state.format = d.format;
        syncFormatPills();
      }
      if (['auto', 'ai-suggest', 'manual'].includes(d.compareMode)) {
        state.compareMode = d.compareMode;
      }
      if (typeof d.allowAiExtraCases === 'boolean') {
        el.optAllowAiExtraCases.checked = d.allowAiExtraCases;
      }
    } catch {
      // ignore
    }
  }

  function getActiveModel() {
    if (state.settings.model === 'custom' && state.settings.customModel.trim()) {
      return state.settings.customModel.trim();
    }
    return state.settings.model === 'custom' ? 'gemini-2.5-flash' : state.settings.model;
  }

  function hasApiKey() {
    return Boolean(state.settings.apiKey && state.settings.apiKey.trim());
  }

  function updateModeUI() {
    const apiOn = hasApiKey();
    el.modeIndicator.classList.toggle('is-api', apiOn);
    el.modeLabel.textContent = apiOn
      ? `Gemini直接実行 (${getActiveModel()})`
      : 'プロンプト生成モード（API不要）';
    el.btnPrimaryAction.textContent = apiOn
      ? '記事を生成（Gemini）'
      : '最適プロンプトを生成';
    el.btnRunOcrAll.disabled = !apiOn || state.images.length === 0 || state.isBusy;
    el.btnAiSuggestIncidents.disabled = !apiOn || state.isBusy;
    el.btnAiSuggestIncidents.textContent = apiOn ? '記事からAI提案' : 'APIキー設定で有効';
    el.aiSuggestNote.textContent = apiOn
      ? '元記事のテーマに合わせて、Geminiが日本の関連事例・統計・規制動向を3〜5件提案します（要出典確認）。'
      : 'Gemini APIキー未設定時は、下のプロンプトに「元記事の内容に最も合う日本事例・統計を選定すること」という指示を自動で組み込みます。';
    el.ocrHint.textContent = apiOn
      ? 'Gemini APIキーが設定されています。「画像を一括OCR」で表や図表のテキストを自動抽出できます。'
      : 'Gemini APIキーを設定すると「画像を一括OCR」で表・図の文字を自動抽出できます。未設定時は下のメモ欄へ手入力または貼り付けて使います。';
  }

  function syncFormatPills() {
    el.formatGroup.querySelectorAll('.format-pill').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.format === state.format);
    });
  }

  function syncCompareModeButtons() {
    el.compareModeBar.querySelectorAll('.compare-mode-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.compareMode === state.compareMode);
    });
    el.aiSuggestBox.classList.toggle('hidden', state.compareMode === 'manual');
    el.topicStatusBar.classList.toggle('hidden', state.compareMode === 'manual');
  }

  function updateSourceMeta() {
    const len = el.articleBody.value.length;
    el.sourceCharCount.textContent = `${len.toLocaleString()} 文字`;
    const srcText = `${el.articleSource.value}\n${el.articleBody.value}`;
    const hasWechatParams = /mp\.weixin\.qq\.com\/s\?[^ \n]*(exportkey=|pass_ticket=|chksm=)/i.test(srcText);
    el.wechatUrlBanner.classList.toggle('hidden', !hasWechatParams);
  }

  function cleanWechatUrlsInText(text) {
    return text.replace(/https?:\/\/mp\.weixin\.qq\.com\/s\?[^\s)]+/gi, (urlStr) => {
      try {
        const u = new URL(urlStr);
        const keep = ['__biz', 'mid', 'idx', 'sn'];
        const next = new URLSearchParams();
        keep.forEach((k) => {
          const v = u.searchParams.get(k);
          if (v) next.set(k, v);
        });
        return next.toString() ? `https://mp.weixin.qq.com/s?${next.toString()}` : urlStr;
      } catch {
        return urlStr;
      }
    });
  }

  // Dynamic topic detection & incident matching
  function getArticleCombinedText() {
    const ocrTexts = state.images.map((img) => `${img.caption} ${img.ocrText}`).join('\n');
    return `${el.articleTitle.value}\n${el.articleBody.value}\n${el.customAngle.value}\n${ocrTexts}`.toLowerCase();
  }

  function detectTopics(text) {
    if (!text.trim()) return [];
    const rules = window.TOPIC_RULES || [];
    const scored = rules.map((rule) => {
      let score = 0;
      rule.keywords.forEach((kw) => {
        const k = kw.toLowerCase();
        if (k && text.includes(k)) {
          score += k.length >= 3 ? 2 : 1;
        }
      });
      return { id: rule.id, label: rule.label, score };
    });
    return scored
      .filter((item) => item.score >= 2)
      .sort((a, b) => b.score - a.score);
  }

  function scoreIncident(inc, text, detectedTopicIds) {
    if (!text.trim()) return 0;
    let score = 0;
    const kwList = Array.isArray(inc.keywords) ? inc.keywords : [];
    const seen = new Set();
    kwList.forEach((kw) => {
      const k = kw.toLowerCase().trim();
      if (!k || seen.has(k)) return;
      if (text.includes(k)) {
        score += k.length >= 3 ? 2 : 1;
        seen.add(k);
      }
    });

    // Topic overlap adds modest weight only when keyword relevance already exists or topics match strongly
    if (Array.isArray(inc.topics)) {
      const overlap = inc.topics.filter((t) => detectedTopicIds.has(t)).length;
      if (overlap > 0 && score > 0) {
        score += overlap;
      }
    }
    return score;
  }

  function runAutoMatch({ applySelection = true } = {}) {
    const text = getArticleCombinedText();
    state.detectedTopics = detectTopics(text);
    const topicIds = new Set(state.detectedTopics.map((t) => t.id));
    state.incidentMatchScores = new Map();

    const ranked = state.incidents
      .map((inc) => {
        const score = scoreIncident(inc, text, topicIds);
        state.incidentMatchScores.set(inc.id, score);
        return { inc, score };
      })
      .sort((a, b) => b.score - a.score);

    const strongMatches = ranked.filter((r) => r.score >= MATCH_THRESHOLD);

    if (applySelection) {
      if (state.compareMode === 'auto') {
        state.selectedIncidentIds.clear();
        strongMatches.slice(0, MAX_AUTO_SELECTED).forEach((r) => {
          state.selectedIncidentIds.add(r.inc.id);
        });
      } else if (state.compareMode === 'ai-suggest') {
        // Keep only AI-suggested selections unless user manually checked library items
        for (const id of Array.from(state.selectedIncidentIds)) {
          if (!id.startsWith('aisug_')) state.selectedIncidentIds.delete(id);
        }
      }
    }

    renderTopicStatus(text.trim().length > 0, strongMatches.length);
    renderIncidentFilterChips();
    renderIncidents();
    renderCompareTab();
    if (state.activeTab === 'prompt') {
      const built = buildRewritePrompt();
      state.promptText = built;
      el.promptEditor.value = built;
    }
  }

  function scheduleAutoMatch() {
    clearTimeout(rematchTimer);
    rematchTimer = setTimeout(() => {
      if (state.compareMode === 'auto') {
        runAutoMatch({ applySelection: true });
      } else {
        runAutoMatch({ applySelection: false });
      }
    }, 260);
  }

  function renderTopicStatus(hasInput, strongCount) {
    el.topicStatusBar.classList.remove('is-empty-match');
    el.detectedTopicChips.textContent = '';

    if (!hasInput) {
      el.topicStatusText.textContent = '元記事を入力すると、内容に合う日本事例を自動で判定します。';
      el.detectedTopicChips.classList.add('hidden');
      return;
    }

    if (state.compareMode === 'ai-suggest') {
      el.topicStatusText.textContent = '「AIに毎回選定させる」モード中：内蔵の固定事例を押し付けず、記事内容に合う日本事例を都度選定します。';
    } else if (strongCount > 0) {
      el.topicStatusText.textContent = `元記事との一致から ${Math.min(strongCount, MAX_AUTO_SELECTED)} 件の内蔵事例を自動選択しました（手動で変更できます）。`;
    } else {
      el.topicStatusBar.classList.add('is-empty-match');
      el.topicStatusText.textContent = 'この記事のテーマに近い内蔵事例は見つかりませんでした。無関係な事例は選ばず、AIが記事に合う日本事例を選定する指示を自動で入れます。';
    }

    if (state.detectedTopics.length > 0) {
      el.detectedTopicChips.classList.remove('hidden');
      const label = document.createElement('span');
      label.textContent = '検出テーマ：';
      el.detectedTopicChips.appendChild(label);
      state.detectedTopics.slice(0, 4).forEach((t) => {
        const chip = document.createElement('span');
        chip.className = 'topic-chip';
        chip.textContent = t.label;
        el.detectedTopicChips.appendChild(chip);
      });
    } else {
      el.detectedTopicChips.classList.add('hidden');
    }
  }

  // Image handling
  function fileToImageEntry(file) {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/')) {
        reject(new Error('画像ファイルではありません'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result);
        const commaIdx = dataUrl.indexOf(',');
        resolve({
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name || `screenshot_${state.images.length + 1}.png`,
          mimeType: file.type,
          dataUrl,
          base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '',
          caption: `図${state.images.length + 1}`,
          ocrText: ''
        });
      };
      reader.onerror = () => reject(new Error('画像の読み込みに失敗しました'));
      reader.readAsDataURL(file);
    });
  }

  async function addImageFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    for (const file of files) {
      try {
        const entry = await fileToImageEntry(file);
        state.images.push(entry);
      } catch (err) {
        showToast(err.message);
      }
    }
    renderImages();
    updateModeUI();
    showToast(`${files.length}枚の画像を追加しました`);
  }

  function renderImages() {
    el.imageList.textContent = '';
    state.images.forEach((img, idx) => {
      const card = document.createElement('div');
      card.className = 'image-item';

      const thumb = document.createElement('img');
      thumb.className = 'image-thumb';
      thumb.src = img.dataUrl;
      thumb.alt = img.caption || img.name;

      const body = document.createElement('div');
      body.className = 'image-item-body';

      const top = document.createElement('div');
      top.className = 'image-item-top';

      const capInput = document.createElement('input');
      capInput.className = 'input';
      capInput.type = 'text';
      capInput.value = img.caption;
      capInput.placeholder = `図${idx + 1}：キャプション（例：攻撃経路）`;
      capInput.addEventListener('input', () => {
        img.caption = capInput.value;
      });

      const ocrBtn = document.createElement('button');
      ocrBtn.className = 'btn btn-sm';
      ocrBtn.type = 'button';
      ocrBtn.textContent = 'OCR';
      ocrBtn.disabled = !hasApiKey() || state.isBusy;
      ocrBtn.title = hasApiKey() ? 'Geminiでこの画像内の文字を抽出します' : '設定でGemini APIキーを登録すると使えます';
      ocrBtn.addEventListener('click', () => runOcrForImage(img.id));

      const delBtn = document.createElement('button');
      delBtn.className = 'btn btn-ghost btn-sm';
      delBtn.type = 'button';
      delBtn.textContent = '削除';
      delBtn.addEventListener('click', () => {
        state.images = state.images.filter((x) => x.id !== img.id);
        renderImages();
        updateModeUI();
        scheduleAutoMatch();
      });

      top.append(capInput, ocrBtn, delBtn);

      const memo = document.createElement('textarea');
      memo.className = 'textarea';
      memo.placeholder = 'この画像内の文字起こし・表・要点メモ（OCR結果がここに入ります）';
      memo.value = img.ocrText;
      memo.addEventListener('input', () => {
        img.ocrText = memo.value;
        scheduleAutoMatch();
      });

      body.append(top, memo);
      card.append(thumb, body);
      el.imageList.appendChild(card);
    });
  }

  // Filter chips & incidents rendering
  function renderIncidentFilterChips() {
    el.incidentFilterChips.textContent = '';
    const categories = ['すべて'];
    state.incidents.forEach((inc) => {
      const cat = (inc.category || '').trim();
      if (cat && !categories.includes(cat)) categories.push(cat);
    });
    if (!categories.includes(state.activeCategoryFilter)) {
      state.activeCategoryFilter = 'すべて';
    }
    categories.forEach((cat) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `filter-chip${state.activeCategoryFilter === cat ? ' is-active' : ''}`;
      btn.textContent = cat;
      btn.addEventListener('click', () => {
        state.activeCategoryFilter = cat;
        renderIncidentFilterChips();
        renderIncidents();
      });
      el.incidentFilterChips.appendChild(btn);
    });
  }

  function renderAiSuggestedList() {
    el.aiSuggestedList.textContent = '';
    if (!state.aiSuggestedIncidents.length) {
      el.aiSuggestedList.classList.add('hidden');
      return;
    }
    el.aiSuggestedList.classList.remove('hidden');

    state.aiSuggestedIncidents.forEach((inc) => {
      const card = document.createElement('label');
      card.className = 'incident-card';
      if (state.selectedIncidentIds.has(inc.id)) card.classList.add('is-selected');

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = state.selectedIncidentIds.has(inc.id);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) state.selectedIncidentIds.add(inc.id);
        else state.selectedIncidentIds.delete(inc.id);
        card.classList.toggle('is-selected', checkbox.checked);
        updateSelectedIncidentCount();
        renderCompareTab();
      });

      const content = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'incident-title';

      const yearBadge = document.createElement('span');
      yearBadge.className = 'incident-year';
      yearBadge.textContent = inc.year || '時期要確認';

      const aiBadge = document.createElement('span');
      aiBadge.className = 'ai-badge';
      aiBadge.textContent = 'AI提案・要確認';

      const titleText = document.createElement('span');
      titleText.textContent = inc.title;
      title.append(yearBadge, aiBadge, titleText);

      const summary = document.createElement('p');
      summary.className = 'incident-summary';
      summary.textContent = inc.summary;

      const src = document.createElement('div');
      src.className = 'incident-source';
      src.textContent = `出典候補: ${inc.source || '未確認（公開前に確認してください）'}`;
      content.append(title, summary, src);

      const actCol = document.createElement('div');
      actCol.className = 'incident-card-actions';

      const saveBtn = document.createElement('button');
      saveBtn.className = 'btn btn-sm';
      saveBtn.type = 'button';
      saveBtn.textContent = '保存';
      saveBtn.title = 'この事例を内蔵ライブラリに保存';
      saveBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const savedId = `custom_${Date.now()}`;
        const newEntry = {
          id: savedId,
          year: inc.year || '時期要確認',
          category: inc.category || 'AI提案保存',
          title: inc.title,
          summary: inc.summary,
          parallel: inc.parallel || '',
          source: inc.source || '出典要確認',
          topics: state.detectedTopics.map((t) => t.id),
          keywords: Array.isArray(inc.keywords) ? inc.keywords : []
        };
        state.incidents.unshift(newEntry);
        state.selectedIncidentIds.delete(inc.id);
        state.selectedIncidentIds.add(savedId);
        state.aiSuggestedIncidents = state.aiSuggestedIncidents.filter((x) => x.id !== inc.id);
        saveIncidents();
        renderAiSuggestedList();
        renderIncidentFilterChips();
        renderIncidents();
        renderCompareTab();
        showToast('ライブラリに保存しました（出典をご確認ください）');
      });

      const delBtn = document.createElement('button');
      delBtn.className = 'incident-del';
      delBtn.type = 'button';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        state.aiSuggestedIncidents = state.aiSuggestedIncidents.filter((x) => x.id !== inc.id);
        state.selectedIncidentIds.delete(inc.id);
        renderAiSuggestedList();
        updateSelectedIncidentCount();
        renderCompareTab();
      });

      actCol.append(saveBtn, delBtn);
      card.append(checkbox, content, actCol);
      el.aiSuggestedList.appendChild(card);
    });
  }

  function renderIncidents() {
    el.incidentList.textContent = '';
    const q = state.incidentSearchQuery.trim().toLowerCase();

    const filtered = state.incidents
      .filter((inc) => {
        if (state.activeCategoryFilter !== 'すべて' && inc.category !== state.activeCategoryFilter) {
          return false;
        }
        if (!q) return true;
        const hay = `${inc.year} ${inc.category || ''} ${inc.title} ${inc.summary} ${inc.source || ''} ${(inc.keywords || []).join(' ')}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        if (state.compareMode === 'auto') {
          const sa = state.incidentMatchScores.get(a.id) || 0;
          const sb = state.incidentMatchScores.get(b.id) || 0;
          if (sb !== sa) return sb - sa;
        }
        return 0;
      });

    if (!filtered.length) {
      const p = document.createElement('p');
      p.className = 'helper-note';
      p.style.textAlign = 'center';
      p.style.padding = '12px 0';
      p.textContent = '条件に合う事例はありません。';
      el.incidentList.appendChild(p);
      updateSelectedIncidentCount();
      return;
    }

    filtered.forEach((inc) => {
      const card = document.createElement('label');
      card.className = 'incident-card';
      if (state.selectedIncidentIds.has(inc.id)) card.classList.add('is-selected');

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = state.selectedIncidentIds.has(inc.id);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) state.selectedIncidentIds.add(inc.id);
        else state.selectedIncidentIds.delete(inc.id);
        card.classList.toggle('is-selected', checkbox.checked);
        updateSelectedIncidentCount();
        renderCompareTab();
      });

      const content = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'incident-title';

      const yearBadge = document.createElement('span');
      yearBadge.className = 'incident-year';
      yearBadge.textContent = inc.year;
      title.append(yearBadge);

      const matchScore = state.incidentMatchScores.get(inc.id) || 0;
      if (state.compareMode !== 'manual' && matchScore >= MATCH_THRESHOLD) {
        const mb = document.createElement('span');
        mb.className = 'match-badge';
        mb.textContent = matchScore >= 7 ? '関連度高' : '一致';
        title.append(mb);
      }

      const titleText = document.createElement('span');
      titleText.textContent = inc.title;
      title.append(titleText);

      const summary = document.createElement('p');
      summary.className = 'incident-summary';
      summary.textContent = inc.summary;

      const src = document.createElement('div');
      src.className = 'incident-source';
      src.textContent = `出典: ${inc.source || '未記入'}${inc.category ? ` / ${inc.category}` : ''}`;

      content.append(title, summary, src);

      const delBtn = document.createElement('button');
      delBtn.className = 'incident-del';
      delBtn.type = 'button';
      delBtn.textContent = '×';
      delBtn.title = 'この事例を削除';
      delBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        state.incidents = state.incidents.filter((x) => x.id !== inc.id);
        state.selectedIncidentIds.delete(inc.id);
        saveIncidents();
        renderIncidentFilterChips();
        renderIncidents();
        renderCompareTab();
      });

      card.append(checkbox, content, delBtn);
      el.incidentList.appendChild(card);
    });
    updateSelectedIncidentCount();
  }

  function updateSelectedIncidentCount() {
    el.selectedIncidentsCount.textContent = `${state.selectedIncidentIds.size}件選択`;
  }

  function getSelectedIncidents() {
    const all = [...state.aiSuggestedIncidents, ...state.incidents];
    const seen = new Set();
    return all.filter((inc) => {
      if (!state.selectedIncidentIds.has(inc.id) || seen.has(inc.id)) return false;
      seen.add(inc.id);
      return true;
    });
  }

  function renderCompareTab() {
    el.paneCompare.textContent = '';
    const selected = getSelectedIncidents();
    if (!selected.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const h3 = document.createElement('h3');
      h3.textContent = '固定の比較事例は選択されていません';
      const p = document.createElement('p');
      p.textContent = '記事の内容に合う内蔵事例がない場合や「AIに毎回選定させる」モードでは、プロンプトに「元記事のテーマに最も合う日本の事例・統計・規制動向をAI側で選定して比較すること」という指示が自動挿入されます。';
      empty.append(h3, p);
      el.paneCompare.appendChild(empty);
      return;
    }

    selected.forEach((inc) => {
      const card = document.createElement('div');
      card.className = 'compare-card';
      const h3 = document.createElement('h3');
      h3.textContent = `[${inc.year}] ${inc.title}${inc.isAiSuggested ? '（AI提案・要確認）' : ''}`;
      const pSum = document.createElement('p');
      pSum.textContent = inc.summary;
      card.append(h3, pSum);
      if (inc.parallel) {
        const pPar = document.createElement('p');
        pPar.className = 'compare-parallel';
        pPar.textContent = `対比ポイント：${inc.parallel}`;
        card.appendChild(pPar);
      }
      const pSrc = document.createElement('div');
      pSrc.className = 'compare-source';
      pSrc.textContent = `出典：${inc.source || '未記入'}`;
      card.appendChild(pSrc);
      el.paneCompare.appendChild(card);
    });
  }

  // Build verbatim combination
  function buildVerbatimText() {
    const parts = [];
    const title = el.articleTitle.value.trim();
    const source = el.articleSource.value.trim();
    const body = el.articleBody.value.trim();

    if (el.optFrontmatter.checked) {
      const topicTags = state.detectedTopics.length
        ? state.detectedTopics.slice(0, 3).map((t) => t.label)
        : ['中国金融', '一次情報'];
      parts.push(buildFrontmatter(title || '元記事合稿', 'inbox', topicTags));
    }
    if (title) parts.push(`# ${title}`);
    if (source) parts.push(`出典・メモ: ${source}`);
    if (body) parts.push(body);

    if (state.images.length > 0) {
      parts.push('---');
      parts.push('## スクショ画像の内容（テキストメモ／OCR）');
      state.images.forEach((img, idx) => {
        const cap = img.caption.trim() || `画像 ${idx + 1}`;
        const text = img.ocrText.trim() || '[まだ文字起こしメモが入力されていません]';
        parts.push(`### ${cap}\n\n${text}`);
      });
    }

    return parts.join('\n\n').trim();
  }

  function buildFrontmatter(title, type = 'knowledge', tags = ['中国金融', 'AI']) {
    const today = new Date().toISOString().slice(0, 10);
    const safeTitle = title.replace(/"/g, '\\"');
    return `---\ntitle: "${safeTitle}"\ntype: ${type}\ncreated: ${today}\nupdated: ${today}\ntags: [${tags.join(', ')}]\nstatus: active\n---`;
  }

  // Build high-signal rewrite prompt adapted to the article's actual topic
  function buildRewritePrompt() {
    const formatInfo = FORMAT_META[state.format] || FORMAT_META.note;
    const selected = getSelectedIncidents();
    const title = el.articleTitle.value.trim();
    const source = el.articleSource.value.trim();
    const body = el.articleBody.value.trim();
    const customAngle = el.customAngle.value.trim();
    const topicLabels = state.detectedTopics.map((t) => t.label);

    const sections = [];

    sections.push(`# 役割・発信ペルソナ\n${state.settings.persona.trim()}`);

    if (state.format === 'verbatim') {
      sections.push(`# タスク\n以下の本文と添付画像（または画像メモ）の内容を、1文字も改変・要約せずに正確な全文合稿として整理してください。画像内で解像度などの都合により読めない文字がある場合は推測せず「[原図字迹模糊]」と明記してください。`);
    } else {
      sections.push(`# タスク\n以下の中国語／海外記事と図表情報をもとに、日本の金融業界・事業会社・DX/AI推進担当者に向けて、**${formatInfo.label}** として自然な日本語でリライトしてください。\n\n## 出力形式ガイド\n${formatInfo.guide}`);
    }

    if (state.format !== 'verbatim' && el.optAntiAi.checked) {
      const banned = state.settings.bannedPhrases
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => `- ${p}`)
        .join('\n');
      sections.push(`## 文体ルール（「AIっぽさ」を徹底的に消す）\n- 機械的で左右対称な箇条書きの連発や、大げさなスローガン調を避ける。\n- 一文の長短にメリハリをつけ、現場で実際に話しているような落ち着いた語り口にする。\n- 事実（報道内容・数値）と、自分の視点・所感は自然な流れで明確に分ける。\n- 根拠のない数字や未確認の事実を絶対に創作しない。\n- 以下の定型フレーズは極力使わない：\n${banned}`);
    }

    if (customAngle) {
      sections.push(`## 今回とくに込めたい視点・現場感覚\n${customAngle}`);
    }

    if (state.format !== 'verbatim') {
      if (selected.length > 0 && state.compareMode !== 'ai-suggest') {
        const incBlock = selected
          .map((inc, i) => [
            `### ${i + 1}. [${inc.year}] ${inc.title}${inc.isAiSuggested ? '（AI提案・公開前に要確認）' : ''}`,
            `- 事実: ${inc.summary}`,
            inc.parallel ? `- 対比の切り口: ${inc.parallel}` : '',
            inc.source ? `- 出典: ${inc.source}` : ''
          ].filter(Boolean).join('\n'))
          .join('\n\n');

        let extraNote = '';
        if (el.optAllowAiExtraCases.checked) {
          extraNote = '\n\n※上記のうち元記事の核心と合致するものを優先して使い、さらに元記事のテーマにより直接合う日本の事例・公的統計・規制動向があれば追加して構いません（追加分は必ず出典と要確認の旨を明記し、不確かな数値は創作しないこと）。';
        }
        sections.push(`## 比較に織り込む日本の事例・統計（数値は以下を正確に使うこと）\n${incBlock}${extraNote}`);
      } else if (selected.length > 0 && state.compareMode === 'ai-suggest') {
        const incBlock = selected
          .map((inc, i) => [
            `### ${i + 1}. [${inc.year}] ${inc.title}${inc.isAiSuggested ? '（AI提案・要確認）' : ''}`,
            `- 概要: ${inc.summary}`,
            inc.parallel ? `- 対比の切り口: ${inc.parallel}` : '',
            inc.source ? `- 出典候補: ${inc.source}` : ''
          ].filter(Boolean).join('\n'))
          .join('\n\n');
        sections.push(`## 記事内容に合わせて選定した日本の比較事例\n${incBlock}\n\n※未確認の数値・日付がある場合は断定せず「出典要確認」と注記してください。`);
      } else {
        const topicHint = topicLabels.length ? `\n- 参考（検出テーマ）: ${topicLabels.join('、')}` : '';
        sections.push(`## 日本事例との比較方針（記事内容に合わせて都度選定）\n- まず元記事の核心テーマ・業務領域・技術／制度上の論点を整理する。${topicHint}\n- その論点と構造的に最も近い**日本の重大事例・公的統計・金融庁等の規制動向・業界の取り組み**を2〜4件選定し、対比して考察する。\n- 元記事と無関係な過去の情報漏えい事件などを無理に当てはめないこと。\n- 実在・確認できる事実と数値のみを用い、不確かな細部や最新の推移は断定せず出典・要確認注記を添えること。`);
      }
    }

    const extraRules = [];
    if (el.optFrontmatter.checked) {
      extraRules.push('- 記事の冒頭に YAML Frontmatter（`title`, `type: knowledge`, `created`, `updated`, `tags`, `status: active`）を付ける。');
    }
    if (el.optSources.checked) {
      extraRules.push('- 末尾に、元記事・引用メディアと日本側事例の出典・更新可能性に関する簡潔な注記を入れる。');
    }
    if (extraRules.length) {
      sections.push(`## 追加要件\n${extraRules.join('\n')}`);
    }

    const sourceParts = [];
    if (title) sourceParts.push(`タイトル: ${title}`);
    if (source) sourceParts.push(`出典・メモ: ${source}`);
    sourceParts.push(body || '（本文がまだ入力されていません）');

    if (state.images.length > 0) {
      const imgBlock = state.images
        .map((img, i) => {
          const cap = img.caption.trim() || `画像${i + 1}`;
          const ocr = img.ocrText.trim() || '（画像メモ未入力。画像を直接添付して読み取らせてください）';
          return `### ${cap}\n${ocr}`;
        })
        .join('\n\n');
      sourceParts.push(`## 添付図表・スクショの文字起こしメモ\n${imgBlock}`);
    }

    sections.push(`# 元記事・素材\n${sourceParts.join('\n\n')}`);

    return sections.join('\n\n');
  }

  // Gemini API integration (direct BYOK browser call)
  async function callGemini({ parts, useGrounding = false, responseMimeType = null }) {
    const apiKey = state.settings.apiKey.trim();
    if (!apiKey) throw new Error('Gemini APIキーが設定されていません。');
    const model = encodeURIComponent(getActiveModel());
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const generationConfig = {
      temperature: useGrounding ? 0.35 : 0.7
    };
    if (responseMimeType && !useGrounding) {
      generationConfig.responseMimeType = responseMimeType;
    }

    const payload = {
      contents: [{ role: 'user', parts }],
      generationConfig
    };
    if (useGrounding) {
      payload.tools = [{ google_search: {} }];
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = data?.error?.message || `APIエラー (HTTP ${res.status})`;
      throw new Error(errMsg);
    }

    const candidate = data?.candidates?.[0];
    const text = (candidate?.content?.parts || [])
      .map((p) => p.text || '')
      .join('')
      .trim();

    if (!text) {
      throw new Error('モデルから有効なテキストが返りませんでした。');
    }
    return text;
  }

  function parseJsonArrayFromText(raw) {
    const cleaned = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/, '')
      .replace(/```$/, '')
      .trim();
    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start === -1 || end === -1 || end <= start) {
      throw new Error('JSON配列を解析できませんでした');
    }
    const arr = JSON.parse(cleaned.slice(start, end + 1));
    if (!Array.isArray(arr)) throw new Error('配列形式ではありません');
    return arr;
  }

  function setBusy(busy, message = '') {
    state.isBusy = busy;
    el.statusProgress.classList.toggle('hidden', !busy);
    if (message) el.statusProgressText.textContent = message;
    el.btnPrimaryAction.disabled = busy;
    el.btnMakeVerbatim.disabled = busy;
    el.btnBuildPromptOnly.disabled = busy;
    updateModeUI();
    renderImages();
  }

  async function runAiSuggestIncidents() {
    if (!hasApiKey()) {
      showToast('設定でGemini APIキーを登録してください');
      return;
    }
    const articleText = `${el.articleTitle.value}\n\n${el.articleBody.value}`.trim();
    if (!articleText) {
      showToast('先に元記事の本文を入力してください');
      return;
    }

    setBusy(true, '記事内容に合う日本の比較事例を提案中...');
    try {
      const suggestPrompt = `以下の元記事の内容を読み、日本の金融業界・企業・DX/AI実務家に向けて比較する価値が最も高い「日本の実在する重大事例・公的統計・規制動向・業界ニュース」を3〜5件提案してください。

ルール:
- 元記事の核心テーマ（例：AIガバナンス、決済API、AML/不正検知、クラウド障害、委託先管理、サイバー攻撃など）に直接関係するものだけを選ぶこと。無関係な過去のデータ漏えい事件は選ばないこと。
- 不確かな件数・日付は創作せず「要確認」と明記すること。
- 出力は以下のJSON配列のみ（前置き・解説不要）:
[
  {
    "year": "2026",
    "category": "分類（短く）",
    "title": "事例・統計・規制タイトル",
    "summary": "要点（2文以内）",
    "parallel": "元記事との共通点・対比ポイント",
    "source": "出典名（機関・メディア・公表年）",
    "keywords": ["関連語1", "関連語2", "関連語3"]
  }
]

元記事:
${articleText.slice(0, 6000)}`;

      const useGrounding = el.optGrounding.checked;
      let raw = '';
      try {
        raw = await callGemini({
          parts: [{ text: suggestPrompt }],
          useGrounding,
          responseMimeType: useGrounding ? null : 'application/json'
        });
      } catch (err) {
        if (useGrounding) {
          raw = await callGemini({
            parts: [{ text: suggestPrompt }],
            useGrounding: false,
            responseMimeType: 'application/json'
          });
        } else {
          throw err;
        }
      }

      const items = parseJsonArrayFromText(raw);
      const added = items
        .filter((x) => x && x.title && x.summary)
        .slice(0, 5)
        .map((x, idx) => ({
          id: `aisug_${Date.now()}_${idx}`,
          year: String(x.year || '時期要確認'),
          category: String(x.category || 'AI提案'),
          title: String(x.title),
          summary: String(x.summary),
          parallel: String(x.parallel || ''),
          source: String(x.source || '出典要確認'),
          keywords: Array.isArray(x.keywords) ? x.keywords.map(String) : [],
          isAiSuggested: true
        }));

      if (!added.length) throw new Error('有効な提案事例が取得できませんでした');

      state.aiSuggestedIncidents = added;
      added.forEach((item) => state.selectedIncidentIds.add(item.id));
      renderAiSuggestedList();
      updateSelectedIncidentCount();
      renderCompareTab();
      showToast(`${added.length}件の比較事例を提案しました（公開前に出典確認を推奨）`);
    } catch (err) {
      showToast(`事例提案に失敗: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function runOcrForImage(imageId) {
    const img = state.images.find((x) => x.id === imageId);
    if (!img) return;
    setBusy(true, `${img.caption || img.name} を読み取り中（OCR）...`);
    try {
      const text = await callGemini({
        parts: [
          {
            text: 'この画像に含まれるすべての文字・表・図のラベル・出典を、要約や省略をせず正確に日本語または原文のまま書き起こしてください。表はMarkdownテーブル形式、図は番号付きリストや矢印で構造を保ってください。画質の問題で判読できない文字のみ推測せず「[判読不可]」と記してください。余計な前置きは不要です。'
          },
          {
            inline_data: {
              mime_type: img.mimeType,
              data: img.base64
            }
          }
        ]
      });
      img.ocrText = text;
      scheduleAutoMatch();
      showToast(`${img.caption || img.name} のOCRが完了しました`);
    } catch (err) {
      showToast(`OCR失敗: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function runOcrAll() {
    if (!hasApiKey() || !state.images.length) return;
    for (const img of state.images) {
      if (img.ocrText.trim()) continue;
      await runOcrForImage(img.id);
    }
  }

  async function runPrimaryAction() {
    const body = el.articleBody.value.trim();
    if (!body && state.images.length === 0) {
      showToast('先に元記事の本文または画像を入力してください');
      return;
    }

    const prompt = buildRewritePrompt();
    state.promptText = prompt;
    el.promptEditor.value = prompt;

    if (!hasApiKey()) {
      switchTab('prompt');
      showToast('最適プロンプトを生成しました（コピーしてAIへ貼れます）');
      return;
    }

    setBusy(true, 'Geminiで記事を生成中...');
    try {
      const parts = [{ text: prompt }];
      state.images.forEach((img) => {
        if (!img.ocrText.trim() && img.base64) {
          parts.push({
            inline_data: {
              mime_type: img.mimeType,
              data: img.base64
            }
          });
        }
      });

      const useGrounding = el.optGrounding.checked && state.format !== 'verbatim';
      let resultText = '';
      try {
        resultText = await callGemini({ parts, useGrounding });
      } catch (err) {
        if (useGrounding) {
          showToast('検索グラウンディング非対応のため通常生成へ切替中...');
          resultText = await callGemini({ parts, useGrounding: false });
        } else {
          throw err;
        }
      }

      setOutputText(resultText);
      switchTab('output');
      showToast('記事を生成しました');
    } catch (err) {
      switchTab('prompt');
      showToast(`生成失敗: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  function makeVerbatimNow() {
    const text = buildVerbatimText();
    if (!text) {
      showToast('本文または画像を追加してください');
      return;
    }
    setOutputText(text);
    switchTab('output');
    showToast('全文合稿を作成しました');
  }

  function setOutputText(text) {
    state.outputText = text;
    el.outputEditor.value = text;
    renderMarkdownPreview(text);
    updateOutputStats(text);
  }

  function updateOutputStats(text) {
    const len = text.length;
    el.outputCharCount.textContent = `${len.toLocaleString()} 文字`;
    const mins = len ? Math.max(1, Math.round(len / 450)) : 0;
    el.outputReadTime.textContent = `読了目安 ${mins}分`;

    if (!len) {
      el.clicheBadge.classList.add('hidden');
      el.clicheDetails.classList.add('hidden');
      return;
    }

    const stripped = text.replace(/^---[\s\S]*?---\n?/, '');
    const hits = [];
    state.settings.bannedPhrases.forEach((raw) => {
      const phrase = raw.replace(/^〜/, '').trim();
      if (!phrase) return;
      const count = stripped.split(phrase).length - 1;
      if (count > 0) hits.push({ phrase, count });
    });

    const totalHits = hits.reduce((sum, h) => sum + h.count, 0);
    el.clicheBadge.classList.remove('hidden');
    el.clicheBadge.classList.toggle('is-clean', totalHits === 0);
    el.clicheBadge.classList.toggle('is-warn', totalHits > 0);
    el.clicheBadge.textContent = totalHits === 0 ? 'AI表現 0件' : `AI表現 ${totalHits}件`;

    if (totalHits > 0) {
      el.clicheDetails.classList.remove('hidden');
      el.clicheDetails.textContent = '';
      const label = document.createElement('span');
      label.textContent = '点検候補：';
      el.clicheDetails.appendChild(label);
      hits.forEach((h) => {
        const chip = document.createElement('span');
        chip.className = 'cliche-chip';
        chip.textContent = `${h.phrase} ×${h.count}`;
        el.clicheDetails.appendChild(chip);
      });
    } else {
      el.clicheDetails.classList.add('hidden');
    }
  }

  // Safe DOM-based Markdown renderer
  function renderInline(parent, text) {
    const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;
    let last = 0;
    let m;
    while ((m = tokenRegex.exec(text)) !== null) {
      if (m.index > last) {
        parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      }
      const token = m[0];
      if (token.startsWith('**') && token.endsWith('**')) {
        const strong = document.createElement('strong');
        strong.textContent = token.slice(2, -2);
        parent.appendChild(strong);
      } else if (token.startsWith('`') && token.endsWith('`')) {
        const code = document.createElement('code');
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      } else if (token.startsWith('[')) {
        const closeBracket = token.indexOf('](');
        const label = token.slice(1, closeBracket);
        const href = m[2];
        const a = document.createElement('a');
        a.textContent = label;
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        parent.appendChild(a);
      }
      last = m.index + token.length;
    }
    if (last < text.length) {
      parent.appendChild(document.createTextNode(text.slice(last)));
    }
  }

  function renderMarkdownPreview(raw) {
    el.outputPreview.textContent = '';
    if (!raw || !raw.trim()) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const h3 = document.createElement('h3');
      h3.textContent = '執筆デスクの準備ができています';
      const p = document.createElement('p');
      p.textContent = '左に記事テキストを入力して、「最適プロンプトを生成」または「全文合稿だけ作成」を押してください。';
      empty.append(h3, p);
      el.outputPreview.appendChild(empty);
      return;
    }

    let text = raw.replace(/\r\n/g, '\n');

    const fmMatch = text.match(/^---\n([\s\S]*?)\n---\n?/);
    if (fmMatch) {
      const fm = document.createElement('div');
      fm.className = 'frontmatter-block';
      fm.textContent = `---\n${fmMatch[1]}\n---`;
      el.outputPreview.appendChild(fm);
      text = text.slice(fmMatch[0].length);
    }

    const lines = text.split('\n');
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (!line.trim()) {
        i++;
        continue;
      }

      if (line.trim().startsWith('```')) {
        const buf = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          buf.push(lines[i]);
          i++;
        }
        i++;
        const pre = document.createElement('pre');
        const code = document.createElement('code');
        code.textContent = buf.join('\n');
        pre.appendChild(code);
        el.outputPreview.appendChild(pre);
        continue;
      }

      if (/^---+$/.test(line.trim())) {
        el.outputPreview.appendChild(document.createElement('hr'));
        i++;
        continue;
      }

      const hMatch = line.match(/^(#{1,3})\s+(.*)$/);
      if (hMatch) {
        const tag = `h${hMatch[1].length}`;
        const h = document.createElement(tag);
        renderInline(h, hMatch[2]);
        el.outputPreview.appendChild(h);
        i++;
        continue;
      }

      if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(lines[i + 1])) {
        const parseRow = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
        const table = document.createElement('table');
        const thead = document.createElement('thead');
        const hTr = document.createElement('tr');
        parseRow(line).forEach((cell) => {
          const th = document.createElement('th');
          renderInline(th, cell);
          hTr.appendChild(th);
        });
        thead.appendChild(hTr);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        i += 2;
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
          const tr = document.createElement('tr');
          parseRow(lines[i]).forEach((cell) => {
            const td = document.createElement('td');
            renderInline(td, cell);
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
          i++;
        }
        table.appendChild(tbody);
        el.outputPreview.appendChild(table);
        continue;
      }

      if (line.startsWith('>')) {
        const buf = [];
        while (i < lines.length && lines[i].startsWith('>')) {
          buf.push(lines[i].replace(/^>\s?/, ''));
          i++;
        }
        const bq = document.createElement('blockquote');
        buf.forEach((bLine, idx) => {
          if (idx > 0) bq.appendChild(document.createElement('br'));
          renderInline(bq, bLine);
        });
        el.outputPreview.appendChild(bq);
        continue;
      }

      if (/^\s*[-*•]\s+/.test(line)) {
        const ul = document.createElement('ul');
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          const li = document.createElement('li');
          renderInline(li, lines[i].replace(/^\s*[-*•]\s+/, ''));
          ul.appendChild(li);
          i++;
        }
        el.outputPreview.appendChild(ul);
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        const ol = document.createElement('ol');
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          const li = document.createElement('li');
          renderInline(li, lines[i].replace(/^\s*\d+\.\s+/, ''));
          ol.appendChild(li);
          i++;
        }
        el.outputPreview.appendChild(ol);
        continue;
      }

      const pBuf = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,3}\s+|```|---+$|>|\s*[-*•]\s+|\s*\d+\.\s+)/.test(lines[i]) &&
        !(lines[i].includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(lines[i + 1]))
      ) {
        pBuf.push(lines[i]);
        i++;
      }
      const p = document.createElement('p');
      pBuf.forEach((pLine, idx) => {
        if (idx > 0) p.appendChild(document.createElement('br'));
        renderInline(p, pLine);
      });
      el.outputPreview.appendChild(p);
    }
  }

  function stripMarkdown(md) {
    return md
      .replace(/^---[\s\S]*?---\n?/, '')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)')
      .replace(/^>\s?/gm, '')
      .trim();
  }

  // Tabs & view mode
  function switchTab(tab) {
    state.activeTab = tab;
    [el.tabOutput, el.tabPrompt, el.tabCompare].forEach((b) => {
      const active = b.dataset.tab === tab;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    el.paneOutput.classList.toggle('hidden', tab !== 'output');
    el.panePrompt.classList.toggle('hidden', tab !== 'prompt');
    el.paneCompare.classList.toggle('hidden', tab !== 'compare');
    el.viewToggle.classList.toggle('hidden', tab !== 'output');
    if (tab === 'compare') renderCompareTab();
    if (tab === 'prompt') {
      const built = buildRewritePrompt();
      state.promptText = built;
      el.promptEditor.value = built;
    }
  }

  function switchViewMode(mode) {
    state.viewMode = mode;
    el.btnViewPreview.classList.toggle('is-active', mode === 'preview');
    el.btnViewEdit.classList.toggle('is-active', mode === 'edit');
    el.outputPreview.classList.toggle('hidden', mode !== 'preview');
    el.outputEditor.classList.toggle('hidden', mode !== 'edit');
    if (mode === 'preview') renderMarkdownPreview(state.outputText);
  }

  function getActiveCopyText() {
    if (state.activeTab === 'prompt') return el.promptEditor.value;
    if (state.activeTab === 'compare') {
      const sel = getSelectedIncidents();
      if (!sel.length) return '固定の比較事例は選択されていません（AIが元記事の内容に応じて選定します）。';
      return sel
        .map((i) => `[${i.year}] ${i.title}\n${i.summary}\n出典: ${i.source || '未記入'}`)
        .join('\n\n');
    }
    return state.outputText;
  }

  async function copyToClipboard(text, msg = 'コピーしました') {
    if (!text || !text.trim()) {
      showToast('コピーする内容がまだありません');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast(msg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(msg);
    }
  }

  function downloadMarkdown() {
    const text = state.activeTab === 'prompt' ? el.promptEditor.value : state.outputText;
    if (!text || !text.trim()) {
      showToast('保存する内容がまだありません');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const rawTitle = (el.articleTitle.value.trim() || FORMAT_META[state.format].label)
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 48);
    const filename = `${today}_${rawTitle}.md`;
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`${filename} を保存しました`);
  }

  // History
  function renderHistory() {
    el.historyList.textContent = '';
    if (!state.history.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const p = document.createElement('p');
      p.textContent = 'まだ保存された履歴はありません。「履歴保存」ボタンで現在の下書きを保存できます。';
      empty.appendChild(p);
      el.historyList.appendChild(empty);
      return;
    }

    state.history.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'history-item';

      const head = document.createElement('div');
      head.className = 'history-item-head';
      const title = document.createElement('div');
      title.className = 'history-item-title';
      title.textContent = item.title;
      const meta = document.createElement('div');
      meta.className = 'history-item-meta';
      meta.textContent = `${item.createdAt} ・ ${FORMAT_META[item.format]?.label || item.format} ・ ${item.outputText.length.toLocaleString()}文字`;
      head.append(title, meta);

      const actions = document.createElement('div');
      actions.className = 'history-item-actions';

      const loadBtn = document.createElement('button');
      loadBtn.className = 'btn btn-sm';
      loadBtn.type = 'button';
      loadBtn.textContent = '復元';
      loadBtn.addEventListener('click', () => {
        el.articleTitle.value = item.articleTitle || '';
        el.articleSource.value = item.articleSource || '';
        el.articleBody.value = item.articleBody || '';
        setOutputText(item.outputText || '');
        state.format = item.format || 'note';
        syncFormatPills();
        updateSourceMeta();
        runAutoMatch({ applySelection: state.compareMode === 'auto' });
        switchTab('output');
        closeDrawer(el.historyOverlay);
        showToast('履歴から復元しました');
      });

      const delBtn = document.createElement('button');
      delBtn.className = 'btn btn-ghost btn-sm';
      delBtn.type = 'button';
      delBtn.textContent = '削除';
      delBtn.addEventListener('click', () => {
        state.history = state.history.filter((x) => x.id !== item.id);
        saveHistory();
        renderHistory();
      });

      actions.append(loadBtn, delBtn);
      card.append(head, actions);
      el.historyList.appendChild(card);
    });
  }

  // Drawers
  function openDrawer(overlay) {
    overlay.classList.add('is-open');
    overlay.setAttribute('aria-hidden', 'false');
  }

  function closeDrawer(overlay) {
    overlay.classList.remove('is-open');
    overlay.setAttribute('aria-hidden', 'true');
  }

  function populateSettingsDrawer() {
    el.geminiApiKey.value = state.settings.apiKey;
    el.geminiModel.value = state.settings.model;
    el.geminiCustomModel.value = state.settings.customModel;
    el.customModelWrap.classList.toggle('hidden', state.settings.model !== 'custom');
    el.personaText.value = state.settings.persona;
    el.bannedPhrasesText.value = state.settings.bannedPhrases.join('\n');
  }

  // Event bindings
  [el.articleTitle, el.articleSource, el.articleBody, el.customAngle].forEach((input) => {
    input.addEventListener('input', () => {
      updateSourceMeta();
      saveDraft();
      scheduleAutoMatch();
    });
  });

  el.btnCleanWechatUrl.addEventListener('click', () => {
    el.articleSource.value = cleanWechatUrlsInText(el.articleSource.value);
    el.articleBody.value = cleanWechatUrlsInText(el.articleBody.value);
    updateSourceMeta();
    saveDraft();
    showToast('WeChatリンクの一時パラメータを除去しました');
  });

  el.btnClearInput.addEventListener('click', () => {
    el.articleTitle.value = '';
    el.articleSource.value = '';
    el.articleBody.value = '';
    el.customAngle.value = '';
    state.images = [];
    state.aiSuggestedIncidents = [];
    state.selectedIncidentIds.clear();
    renderImages();
    renderAiSuggestedList();
    updateSourceMeta();
    updateModeUI();
    runAutoMatch({ applySelection: true });
    saveDraft();
    showToast('入力をクリアしました');
  });

  el.btnLoadSample.addEventListener('click', () => {
    const s = window.ORIGINAL_SAMPLE_DATA;
    el.articleTitle.value = s.title;
    el.articleSource.value = s.source;
    el.articleBody.value = s.article;
    updateSourceMeta();
    saveDraft();
    runAutoMatch({ applySelection: state.compareMode === 'auto' });
    const prompt = buildRewritePrompt();
    state.promptText = prompt;
    el.promptEditor.value = prompt;
    switchTab('prompt');
    showToast('架空サンプルを読み込み、関連事例を自動判定しました');
  });

  // Comparison mode selector
  el.compareModeBar.addEventListener('click', (e) => {
    const btn = e.target.closest('.compare-mode-btn');
    if (!btn) return;
    state.compareMode = btn.dataset.compareMode;
    syncCompareModeButtons();
    saveDraft();
    if (state.compareMode === 'auto') {
      runAutoMatch({ applySelection: true });
      showToast('記事内容から関連事例を自動選択しました');
    } else if (state.compareMode === 'ai-suggest') {
      runAutoMatch({ applySelection: true });
      showToast('AIが記事内容に合わせて事例を選定するモードに切り替えました');
    } else {
      runAutoMatch({ applySelection: false });
      showToast('手動選択モードに切り替えました');
    }
  });

  el.btnRematchIncidents.addEventListener('click', () => {
    state.compareMode = 'auto';
    syncCompareModeButtons();
    runAutoMatch({ applySelection: true });
    showToast('元記事の内容に合わせて比較事例を再判定しました');
  });

  el.btnAiSuggestIncidents.addEventListener('click', runAiSuggestIncidents);

  el.incidentSearch.addEventListener('input', () => {
    state.incidentSearchQuery = el.incidentSearch.value;
    renderIncidents();
  });

  el.btnClearSelectedIncidents.addEventListener('click', () => {
    state.selectedIncidentIds.clear();
    renderAiSuggestedList();
    renderIncidents();
    renderCompareTab();
    if (state.activeTab === 'prompt') {
      el.promptEditor.value = buildRewritePrompt();
    }
    showToast('選択中の事例を解除しました');
  });

  el.optAllowAiExtraCases.addEventListener('change', () => {
    saveDraft();
    if (state.activeTab === 'prompt') {
      el.promptEditor.value = buildRewritePrompt();
    }
  });

  // Dropzone & paste
  el.imageDropzone.addEventListener('click', () => el.imageFileInput.click());
  el.imageDropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      el.imageFileInput.click();
    }
  });
  el.imageFileInput.addEventListener('change', (e) => {
    addImageFiles(e.target.files);
    e.target.value = '';
  });
  el.imageDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.imageDropzone.classList.add('is-dragover');
  });
  el.imageDropzone.addEventListener('dragleave', () => {
    el.imageDropzone.classList.remove('is-dragover');
  });
  el.imageDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.imageDropzone.classList.remove('is-dragover');
    addImageFiles(e.dataTransfer.files);
  });
  document.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imgs = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imgs.push(f);
      }
    }
    if (imgs.length) addImageFiles(imgs);
  });

  el.btnRunOcrAll.addEventListener('click', runOcrAll);

  // Add incident form
  el.btnToggleAddIncident.addEventListener('click', () => {
    el.addIncidentForm.classList.toggle('hidden');
  });
  el.btnCancelAddIncident.addEventListener('click', () => {
    el.addIncidentForm.classList.add('hidden');
    el.addIncidentForm.reset();
  });
  el.addIncidentForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const keywords = el.newIncKeywords.value
      .split(/[,、\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const entry = {
      id: `custom_${Date.now()}`,
      year: el.newIncYear.value.trim(),
      category: el.newIncCategory.value.trim() || 'カスタム',
      title: el.newIncTitle.value.trim(),
      summary: el.newIncSummary.value.trim(),
      parallel: el.newIncParallel.value.trim(),
      source: el.newIncSource.value.trim() || 'ユーザー追記',
      topics: state.detectedTopics.map((t) => t.id),
      keywords
    };
    state.incidents.unshift(entry);
    state.selectedIncidentIds.add(entry.id);
    saveIncidents();
    renderIncidentFilterChips();
    renderIncidents();
    renderCompareTab();
    el.addIncidentForm.reset();
    el.addIncidentForm.classList.add('hidden');
    showToast('比較事例を追加しました');
  });

  // Format selector
  el.formatGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.format-pill');
    if (!btn) return;
    state.format = btn.dataset.format;
    syncFormatPills();
    saveDraft();
    if (state.activeTab === 'prompt') {
      el.promptEditor.value = buildRewritePrompt();
    }
  });

  // Action buttons
  el.btnPrimaryAction.addEventListener('click', runPrimaryAction);
  el.btnMakeVerbatim.addEventListener('click', makeVerbatimNow);
  el.btnBuildPromptOnly.addEventListener('click', () => {
    const prompt = buildRewritePrompt();
    state.promptText = prompt;
    el.promptEditor.value = prompt;
    switchTab('prompt');
    showToast('プロンプトを更新しました');
  });

  // Studio tabs & view
  [el.tabOutput, el.tabPrompt, el.tabCompare].forEach((b) => {
    b.addEventListener('click', () => switchTab(b.dataset.tab));
  });
  el.btnViewPreview.addEventListener('click', () => switchViewMode('preview'));
  el.btnViewEdit.addEventListener('click', () => switchViewMode('edit'));

  el.outputEditor.addEventListener('input', () => {
    state.outputText = el.outputEditor.value;
    updateOutputStats(state.outputText);
  });

  // Toolbar actions
  el.btnCopyMd.addEventListener('click', () => copyToClipboard(getActiveCopyText(), 'コピーしました'));
  el.btnCopyPlain.addEventListener('click', () => copyToClipboard(stripMarkdown(getActiveCopyText()), 'プレーンテキストでコピーしました'));
  el.btnDownloadMd.addEventListener('click', downloadMarkdown);
  el.btnSaveHistory.addEventListener('click', () => {
    const text = state.outputText.trim();
    if (!text) {
      showToast('保存する生成結果・合稿がまだありません');
      return;
    }
    state.history.unshift({
      id: `h_${Date.now()}`,
      createdAt: new Date().toLocaleString('ja-JP', { hour12: false }),
      title: el.articleTitle.value.trim() || text.split('\n')[0].replace(/^#+\s*/, '').slice(0, 40) || '無題',
      format: state.format,
      articleTitle: el.articleTitle.value,
      articleSource: el.articleSource.value,
      articleBody: el.articleBody.value,
      outputText: text
    });
    saveHistory();
    renderHistory();
    showToast('履歴に保存しました');
  });

  // Settings drawer
  el.btnOpenSettings.addEventListener('click', () => {
    populateSettingsDrawer();
    openDrawer(el.settingsOverlay);
  });
  el.btnCloseSettings.addEventListener('click', () => closeDrawer(el.settingsOverlay));
  el.settingsOverlay.addEventListener('click', (e) => {
    if (e.target === el.settingsOverlay) closeDrawer(el.settingsOverlay);
  });
  el.btnToggleKeyVis.addEventListener('click', () => {
    const isPwd = el.geminiApiKey.type === 'password';
    el.geminiApiKey.type = isPwd ? 'text' : 'password';
    el.btnToggleKeyVis.textContent = isPwd ? '隠す' : '表示';
  });
  el.geminiModel.addEventListener('change', () => {
    el.customModelWrap.classList.toggle('hidden', el.geminiModel.value !== 'custom');
  });
  el.btnClearApiKey.addEventListener('click', () => {
    el.geminiApiKey.value = '';
    state.settings.apiKey = '';
    saveSettings();
    updateModeUI();
    showToast('APIキーを削除しました');
  });
  el.btnSaveSettings.addEventListener('click', () => {
    state.settings.apiKey = el.geminiApiKey.value.trim();
    state.settings.model = el.geminiModel.value;
    state.settings.customModel = el.geminiCustomModel.value.trim();
    state.settings.persona = el.personaText.value.trim() || window.DEFAULT_PERSONA;
    state.settings.bannedPhrases = el.bannedPhrasesText.value
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    saveSettings();
    updateModeUI();
    updateOutputStats(state.outputText);
    closeDrawer(el.settingsOverlay);
    showToast('設定を保存しました');
  });

  el.btnExportData.addEventListener('click', () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      incidents: state.incidents,
      history: state.history,
      settings: {
        model: state.settings.model,
        customModel: state.settings.customModel,
        persona: state.settings.persona,
        bannedPhrases: state.settings.bannedPhrases
      }
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cn-jp-insight-backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('バックアップJSONを保存しました（APIキー除外）');
  });

  el.importDataInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.incidents)) {
          state.incidents = parsed.incidents;
          saveIncidents();
          runAutoMatch({ applySelection: state.compareMode === 'auto' });
        }
        if (Array.isArray(parsed.history)) {
          state.history = parsed.history;
          saveHistory();
          renderHistory();
        }
        if (parsed.settings) {
          state.settings = {
            ...state.settings,
            model: parsed.settings.model || state.settings.model,
            customModel: parsed.settings.customModel || '',
            persona: parsed.settings.persona || state.settings.persona,
            bannedPhrases: Array.isArray(parsed.settings.bannedPhrases) ? parsed.settings.bannedPhrases : state.settings.bannedPhrases
          };
          saveSettings();
          populateSettingsDrawer();
          updateModeUI();
        }
        showToast('JSONを復元しました');
      } catch {
        showToast('JSONの形式が正しくありません');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  el.btnResetDefaults.addEventListener('click', () => {
    state.incidents = window.DEFAULT_JAPAN_INCIDENTS.map((item) => ({ ...item }));
    state.selectedIncidentIds.clear();
    state.aiSuggestedIncidents = [];
    state.settings.persona = window.DEFAULT_PERSONA;
    state.settings.bannedPhrases = [...window.DEFAULT_BANNED_PHRASES];
    saveIncidents();
    saveSettings();
    renderAiSuggestedList();
    runAutoMatch({ applySelection: state.compareMode === 'auto' });
    populateSettingsDrawer();
    updateOutputStats(state.outputText);
    showToast('事例・文体設定を初期化しました');
  });

  // History drawer
  el.btnOpenHistory.addEventListener('click', () => {
    renderHistory();
    openDrawer(el.historyOverlay);
  });
  el.btnCloseHistory.addEventListener('click', () => closeDrawer(el.historyOverlay));
  el.historyOverlay.addEventListener('click', (e) => {
    if (e.target === el.historyOverlay) closeDrawer(el.historyOverlay);
  });
  el.btnClearHistory.addEventListener('click', () => {
    state.history = [];
    saveHistory();
    renderHistory();
    showToast('履歴を全削除しました');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDrawer(el.settingsOverlay);
      closeDrawer(el.historyOverlay);
    }
  });

  // Boot
  restoreDraft();
  syncCompareModeButtons();
  updateSourceMeta();
  updateModeUI();
  runAutoMatch({ applySelection: state.compareMode === 'auto' });
})();
