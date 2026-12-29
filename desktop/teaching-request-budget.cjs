const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const POLICY_FILE = 'teaching-api-acceptance-policy.json';
const LEDGER_FILE = 'teaching-api-acceptance-ledger.json';

class TeachingBudgetError extends Error {
  constructor(message) {
    super(message);
    this.code = 'budget';
  }
}

function finiteMoney(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1_000_000;
}

function validatePolicy(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      value.schemaVersion !== 1 || value.mode !== 'acceptance' || value.active !== true ||
      typeof value.authorizationId !== 'string' || !/^[A-Za-z0-9._:-]{6,120}$/.test(value.authorizationId) ||
      !Number.isSafeInteger(value.maxHttpRequests) || value.maxHttpRequests < 1 || value.maxHttpRequests > 10_000 ||
      !Number.isSafeInteger(value.maxEstimatedTokens) || value.maxEstimatedTokens < 1 || value.maxEstimatedTokens > 10_000_000 ||
      !finiteMoney(value.maxCumulativeCny) || value.maxCumulativeCny <= 0 || value.maxCumulativeCny > 8 ||
      !finiteMoney(value.confirmedPriorSpendCny) ||
      value.priorSpendConfirmed !== true) {
    throw new TeachingBudgetError('验收预算策略无效，或历史累计消费尚未核对。请求已拦截。');
  }

  // Optional acceptance-only limits, allocated in first-seen task order.
  // They never constrain ordinary classroom profiles.
  const slots = value.taskRequestLimits;
  if (slots !== undefined && (!Array.isArray(slots) || !slots.length || slots.length > 512 ||
      slots.some(n => !Number.isSafeInteger(n) || n < 1) ||
      slots.reduce((total, n) => total + n, 0) > value.maxHttpRequests)) {
    throw new TeachingBudgetError('验收分任务请求上限无效。请求已拦截。');
  }
  let pricing = null;
  if (value.pricing !== undefined) {
    const item = value.pricing;
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        typeof item.modelId !== 'string' || !/^[\w./:+-]{1,100}$/.test(item.modelId) ||
        !finiteMoney(item.inputCnyPerMillion) || !finiteMoney(item.outputCnyPerMillion) ||
        typeof item.verifiedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.verifiedAt) ||
        typeof item.source !== 'string' || !item.source.trim() || item.source.length > 300) {
      throw new TeachingBudgetError('验收预算费率记录无效。请求已拦截。');
    }
    pricing = {
      modelId: item.modelId,
      inputCnyPerMillion: item.inputCnyPerMillion,
      outputCnyPerMillion: item.outputCnyPerMillion,
      verifiedAt: item.verifiedAt,
      source: item.source,
    };
  }
  return {
    authorizationId: value.authorizationId,
    taskRequestLimits: slots,
    maxHttpRequests: value.maxHttpRequests,
    maxEstimatedTokens: value.maxEstimatedTokens,
    maxCumulativeCny: value.maxCumulativeCny,
    confirmedPriorSpendCny: value.confirmedPriorSpendCny,
    pricing,
  };
}

function ceilMoney(value) {
  return Math.ceil(Math.max(0, value) * 1_000_000) / 1_000_000;
}

function responseUsage(usage) {
  const safe = value => Number.isSafeInteger(value) && value >= 0;
  if (!usage || typeof usage !== 'object' || !safe(usage.total_tokens)) return null;
  const prompt = safe(usage.prompt_tokens) ? usage.prompt_tokens : null;
  const completion = safe(usage.completion_tokens) ? usage.completion_tokens : null;
  return { total: usage.total_tokens, prompt, completion };
}

function createTeachingRequestBudget({ profile, requireAcceptance = false, continuation = false, policyPath = path.join(profile, POLICY_FILE), ledgerPath = path.join(profile, LEDGER_FILE), now = () => new Date().toISOString() }) {
  if (typeof profile !== 'string' || !path.isAbsolute(profile) || typeof policyPath !== 'string' || !path.isAbsolute(policyPath) ||
      typeof ledgerPath !== 'string' || !path.isAbsolute(ledgerPath)) {
    throw new TypeError('教学验收预算路径必须是绝对路径。');
  }

  function policy() {
    let source;
    try { source = fs.readFileSync(policyPath, 'utf8'); }
    catch (error) {
      if (error.code === 'ENOENT') {
        if (requireAcceptance) throw new TeachingBudgetError('本次验收要求先启用累计预算策略，未向服务商发送请求。');
        if (fs.existsSync(ledgerPath)) throw new TeachingBudgetError('累计预算策略缺失但历史账本仍在。为防止预算被清零，请求已拦截。');
        return null;
      }
      throw new TeachingBudgetError('无法安全读取验收预算策略。请求已拦截。');
    }
    try {
      const value = validatePolicy(JSON.parse(source));
      if (requireAcceptance && (!value.taskRequestLimits || value.pricing?.modelId !== 'deepseek-flash' ||
          !value.pricing.inputCnyPerMillion || !value.pricing.outputCnyPerMillion)) {
        throw new TeachingBudgetError('本次验收缺少 Flash 分任务配额或费率。请求已拦截。');
      }
      // The opt-in Flash smoke run is narrower than the ordinary QA policy.
      // Enforce both ceilings even when an old, otherwise valid policy is present.
      if (requireAcceptance && continuation && (value.maxEstimatedTokens > 10_000_000 ||
          value.taskRequestLimits.some(n => n > 14) || value.maxHttpRequests !== value.taskRequestLimits.reduce((a,b)=>a+b, 0) ||
          value.pricing.inputCnyPerMillion < 2 || value.pricing.outputCnyPerMillion < 8)) {
        throw new TeachingBudgetError('后续批次累计预算或费率不符合限制。');
      }
      if (requireAcceptance && !continuation && (value.maxHttpRequests > 12 ||
          value.maxEstimatedTokens > 180_000 ||
          value.taskRequestLimits.length !== 3 ||
          value.taskRequestLimits.some((limit, index) => limit > [1, 4, 6][index]) ||
          value.maxHttpRequests - value.taskRequestLimits.reduce((a, b) => a + b, 0) > 1 ||
          value.maxCumulativeCny > value.confirmedPriorSpendCny + 0.5 ||
          value.pricing.inputCnyPerMillion < 2 || value.pricing.outputCnyPerMillion < 8)) {
        throw new TeachingBudgetError('Flash 首批验收策略超出授权范围或费率过低。请求已拦截。');
      }
      return value;
    }
    catch (error) {
      if (error instanceof TeachingBudgetError) throw error;
      throw new TeachingBudgetError('验收预算策略无法解析。请求已拦截。');
    }
  }

  function readLedger(activePolicy) {
    let ledger;
    try { ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')); }
    catch (error) {
      if (error.code === 'ENOENT') {
        if (continuation) throw new TeachingBudgetError('缺少首批累计账本，禁止重建。')
        return {
          schemaVersion: 1,
          authorizationId: activePolicy.authorizationId,
          confirmedPriorSpendCny: activePolicy.confirmedPriorSpendCny,
          records: [],
          createdAt: now(),
          updatedAt: now(),
        };
      }
      throw new TeachingBudgetError('无法安全读取累计验收账本。请求已拦截。');
    }
    if (!ledger || typeof ledger !== 'object' || Array.isArray(ledger) || ledger.schemaVersion !== 1 ||
        ledger.authorizationId !== activePolicy.authorizationId || !finiteMoney(ledger.confirmedPriorSpendCny) ||
        !Array.isArray(ledger.records) || ledger.records.length > 10_000 ||
        ledger.records.some(record => !record || typeof record !== 'object' ||
          typeof record.id !== 'string' || !Number.isSafeInteger(record.estimatedTokens) || record.estimatedTokens < 0 ||
          !Number.isSafeInteger(record.tokensHeld) || record.tokensHeld < 0 ||
          !finiteMoney(record.cnyHeld) || !['reserved', 'unknown', 'reconciled', 'overrun'].includes(record.status))) {
      throw new TeachingBudgetError('累计验收账本无效或属于另一授权。为防止预算清零，请求已拦截。');
    }
    if (continuation && (ledger.records.length === 0 ||
        ledger.confirmedPriorSpendCny !== activePolicy.confirmedPriorSpendCny)) {
      throw new TeachingBudgetError('续测必须保留已确认的累计基数与首批账本。');
    }
    if (activePolicy.confirmedPriorSpendCny < ledger.confirmedPriorSpendCny) {
      throw new TeachingBudgetError('新策略试图降低已确认的历史消费基数。累计预算未重置，请求已拦截。');
    }
    if (activePolicy.confirmedPriorSpendCny > ledger.confirmedPriorSpendCny) {
      ledger.confirmedPriorSpendCny = activePolicy.confirmedPriorSpendCny;
    }
    return ledger;
  }

  function writeLedger(ledger) {
    fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
    ledger.updatedAt = now();
    const temporary = `${ledgerPath}.${process.pid}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify(ledger), { flag: 'wx', mode: 0o600 });
      const handle = fs.openSync(temporary, 'r+');
      try { fs.fsyncSync(handle); } finally { fs.closeSync(handle); }
      fs.renameSync(temporary, ledgerPath);
    } catch {
      throw new TeachingBudgetError('无法持久保存预算预占。为避免超额，请求已拦截。');
    } finally {
      try { fs.unlinkSync(temporary); } catch { /* already renamed or absent */ }
    }
  }

  function totals(ledger) {
    return {
      requests: ledger.records.length,
      tokens: ledger.records.reduce((sum, item) => sum + item.tokensHeld, 0),
      cny: ledger.confirmedPriorSpendCny + ledger.records.reduce((sum, item) => sum + item.cnyHeld, 0),
    };
  }

  function estimatedCost(activePolicy, inputTokens, outputTokens, modelId, requestKind) {
    if (requestKind === 'model-discovery') return 0;
    const pricing = activePolicy.pricing;
    if (!pricing || pricing.modelId !== modelId) throw new TeachingBudgetError('没有与当前 model ID 匹配的已核验费率，无法安全估算费用。未向服务商发送请求。');
    return ceilMoney((inputTokens * pricing.inputCnyPerMillion + outputTokens * pricing.outputCnyPerMillion) / 1_000_000);
  }

  function taskSlot(activePolicy, ledger, input) {
    const limits = activePolicy.taskRequestLimits;
    if (!limits) return {};
    const generations = ledger.records.filter(r => r.requestKind !== 'model-discovery');
    const discoveries = ledger.records.length - generations.length;
    if (generations.some(r => r.requestKind !== 'route' || !/^[a-f0-9-]{36}$/.test(r.taskKey))) {
      throw new TeachingBudgetError('验收账本中有未归属的生成请求，需先核对。');
    }
    if (input.requestKind === 'model-discovery') {
      if (discoveries >= activePolicy.maxHttpRequests - limits.reduce((a, b) => a + b, 0))
        throw new TeachingBudgetError('模型列表请求额度已用完。');
      return {};
    }
    const taskKey = input.requestKind === 'route' &&
      /^p3-p3-([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})-[1-9]\d*-[a-f0-9]{8}$/.exec(input.requestId)?.[1];
    if (!taskKey) throw new TeachingBudgetError('仅允许本批次 UI.2 教学任务请求。');
    const order = [...new Set([...generations.map(r => r.taskKey), taskKey])];
    const limit = limits[order.indexOf(taskKey)];
    if (!limit || generations.filter(r => r.taskKey === taskKey).length >= limit)
      throw new TeachingBudgetError('此任务的验收请求额度已用完，未向服务商发送请求。');
    return { taskKey };
  }

  function reserve(input) {
    const activePolicy = policy();
    if (!activePolicy) return { active: false };
    if (!input || typeof input !== 'object' || !Number.isSafeInteger(input.estimatedInputTokens) || input.estimatedInputTokens < 0 ||
        !Number.isSafeInteger(input.estimatedOutputTokens) || input.estimatedOutputTokens < 0 ||
        typeof input.modelId !== 'string' || input.modelId.length > 100 ||
        typeof input.requestKind !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(input.requestKind)) {
      throw new TeachingBudgetError('请求预算信息无效。请求已拦截。');
    }
    const ledger = readLedger(activePolicy);
    if (requireAcceptance && ledger.records.some(record => record.status !== 'reconciled')) {
      throw new TeachingBudgetError('验收账本存在未完成、超限或用量未知的请求，需先核对。未发送新请求。');
    }
    const current = totals(ledger);
    const estimatedTokens = input.estimatedInputTokens + input.estimatedOutputTokens;
    if (input.requestKind !== 'model-discovery' && (!activePolicy.pricing || activePolicy.pricing.modelId !== input.modelId)) {
      throw new TeachingBudgetError('没有与当前 model ID 匹配的已核验费率，无法安全估算费用。未向服务商发送请求。');
    }
    if (!Number.isSafeInteger(estimatedTokens) || current.requests + 1 > activePolicy.maxHttpRequests) {
      throw new TeachingBudgetError('已达到本次真实 API 请求次数上限，未向服务商发送请求。');
    }
    if (current.tokens + estimatedTokens > activePolicy.maxEstimatedTokens) {
      throw new TeachingBudgetError('本次请求的保守 Token 预估将超过累计验收预算，未向服务商发送请求。');
    }
    if (current.cny >= activePolicy.maxCumulativeCny) {
      throw new TeachingBudgetError('累计费用预算已用完或被未知费用预占，未向服务商发送请求。');
    }
    const cnyHeld = estimatedCost(activePolicy, input.estimatedInputTokens, input.estimatedOutputTokens,
      input.modelId, input.requestKind);
    if (current.cny + cnyHeld > activePolicy.maxCumulativeCny + 0.0000001) {
      throw new TeachingBudgetError('本次请求的费用上界将超过累计验收上限，未向服务商发送请求。');
    }
    const reservation = {
      id: randomUUID(),
      ...taskSlot(activePolicy, ledger, input),
      createdAt: now(),
      requestKind: input.requestKind,
      modelId: input.modelId,
      estimatedInputTokens: input.estimatedInputTokens,
      estimatedOutputTokens: input.estimatedOutputTokens,
      estimatedTokens,
      tokensHeld: estimatedTokens,
      cnyHeld,
      status: 'reserved',
    };
    ledger.records.push(reservation);
    writeLedger(ledger);
    return { active: true, id: reservation.id };
  }

  function updateReservation(reservation, callback) {
    if (!reservation?.active || typeof reservation.id !== 'string') return;
    const activePolicy = policy();
    if (!activePolicy) return;
    const ledger = readLedger(activePolicy);
    const record = ledger.records.find(item => item.id === reservation.id);
    if (!record || record.status !== 'reserved') return;
    callback(record, activePolicy, ledger);
    writeLedger(ledger);
  }

  function reconcile(reservation, usage, reportedModel) {
    const actual = responseUsage(usage);
    if (!actual) return false;
    if (requireAcceptance && actual.prompt !== null && actual.completion !== null &&
        actual.prompt + actual.completion !== actual.total) return false;
    updateReservation(reservation, (record, activePolicy, ledger) => {
      record.tokensHeld = actual.total;
      const pricing = activePolicy.pricing;
      if (pricing && pricing.modelId === record.modelId) {
        const hasSplit = actual.prompt !== null && actual.completion !== null && actual.prompt + actual.completion === actual.total;
        const amount = hasSplit
          ? (actual.prompt * pricing.inputCnyPerMillion + actual.completion * pricing.outputCnyPerMillion) / 1_000_000
          : actual.total * Math.max(pricing.inputCnyPerMillion, pricing.outputCnyPerMillion) / 1_000_000;
        record.cnyHeld = ceilMoney(amount);
        record.costBasis = hasSplit ? 'estimated-from-usage' : 'estimated-at-highest-rate';
      }
      // Usage is supplier-reported. The invoice amount is not.
      record.costKnown = false;
      record.actualTokens = actual.total;
      record.promptTokens = actual.prompt;
      record.completionTokens = actual.completion;
      if (typeof reportedModel === 'string' && /^deepseek-[a-z0-9.-]{1,80}$/i.test(reportedModel)) {
        record.reportedModel = reportedModel;
      }
      record.reconciledAt = now();
      record.status = 'reconciled';
      const otherCny = ledger.records.filter(item => item.id !== record.id).reduce((sum, item) => sum + item.cnyHeld, 0);
      if (totals(ledger).tokens > activePolicy.maxEstimatedTokens ||
          ledger.confirmedPriorSpendCny + otherCny + record.cnyHeld > activePolicy.maxCumulativeCny + 0.0000001) {
        record.status = 'overrun';
      }
    });
    return true;
  }

  function markUnknown(reservation, reason) {
    updateReservation(reservation, (record, activePolicy, ledger) => {
      if (record.requestKind !== 'model-discovery') {
        const otherRecords = ledger.records.filter(item => item.id !== record.id);
        const otherTokens = otherRecords.reduce((sum, item) => sum + item.tokensHeld, 0);
        const otherCny = otherRecords.reduce((sum, item) => sum + item.cnyHeld, 0);
        // If the provider may have received the request but generation usage is
        // unavailable, reserve the entire remaining envelope so a retry cannot
        // silently spend past the authorized cap. A model-list GET has no model
        // generation usage, so it only consumes its durable HTTP request slot.
        record.tokensHeld = Math.max(0, activePolicy.maxEstimatedTokens - otherTokens);
        record.cnyHeld = ceilMoney(Math.max(0, activePolicy.maxCumulativeCny - ledger.confirmedPriorSpendCny - otherCny));
      }
      record.status = 'unknown';
      record.outcome = typeof reason === 'string' && /^[a-z-]{1,32}$/.test(reason) ? reason : 'unknown';
    });
  }

  function state() {
    const activePolicy = policy();
    if (!activePolicy) return { mode: 'normal', acceptanceLimited: false };
    const ledger = readLedger(activePolicy);
    return {
      mode: 'acceptance', acceptanceLimited: true,
      authorizationId: activePolicy.authorizationId,
      maxHttpRequests: activePolicy.maxHttpRequests,
      maxEstimatedTokens: activePolicy.maxEstimatedTokens,
      maxCumulativeCny: activePolicy.maxCumulativeCny,
      totals: totals(ledger),
      unknownOutcomes: ledger.records.filter(item => item.status === 'unknown' || item.status === 'reserved').length,
      pricingKnown: Boolean(activePolicy.pricing),
    };
  }

  return { reserve, reconcile, markUnknown, state };
}

module.exports = { TeachingBudgetError, createTeachingRequestBudget, POLICY_FILE, LEDGER_FILE };
