import React, { useEffect, useState } from 'react';
import { ModalShell } from './Modals';
import type {
  CoolingTargetPart,
  ExperienceStatus,
  LiubaiState,
  LongTermItem,
} from '../types/liubai';
import {
  calcCycleSpending,
  calcPortfolioSummary,
  formatCurrency,
  formatPercent,
  LIUBAI_EMOTION_TRIGGERS,
  LIUBAI_EXPERIENCE_CATEGORIES,
  LIUBAI_GROWTH_CATEGORIES,
  LIUBAI_LONGTERM_CATEGORIES,
} from '../utils/liubai';
import { today, uid } from '../utils/defaults';

const inputCls =
  'w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]';

interface WeeklyUpdateModalProps {
  open: boolean;
  onClose: () => void;
  liubai: LiubaiState;
  onSave: (updater: (prev: LiubaiState) => LiubaiState) => void;
}

export const WeeklyUpdateModal: React.FC<WeeklyUpdateModalProps> = ({ open, onClose, liubai, onSave }) => {
  const [date, setDate] = useState(today());
  const [cash, setCash] = useState(String(liubai.liquidCash));
  const [etfMap, setEtfMap] = useState<Record<string, { cost: string; mv: string }>>({});
  const [otherMap, setOtherMap] = useState<Record<string, { cost: string; mv: string }>>({});

  useEffect(() => {
    if (!open) return;
    setDate(today());
    setCash(String(liubai.liquidCash));
    const em: Record<string, { cost: string; mv: string }> = {};
    liubai.etfHoldings.forEach((h) => {
      em[h.id] = { cost: String(h.costBasis), mv: String(h.marketValue) };
    });
    setEtfMap(em);
    const om: Record<string, { cost: string; mv: string }> = {};
    liubai.otherInvestments.forEach((o) => {
      om[o.id] = { cost: String(o.costBasis), mv: String(o.marketValue) };
    });
    setOtherMap(om);
  }, [open, liubai]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextCash = Math.max(0, Number(cash) || 0);
    onSave((prev) => {
      const nextEtf = prev.etfHoldings.map((h) => ({
        ...h,
        costBasis: Math.max(0, Number(etfMap[h.id]?.cost) || 0),
        marketValue: Math.max(0, Number(etfMap[h.id]?.mv) || 0),
      }));
      const nextOther = prev.otherInvestments.map((o) => ({
        ...o,
        costBasis: Math.max(0, Number(otherMap[o.id]?.cost) || 0),
        marketValue: Math.max(0, Number(otherMap[o.id]?.mv) || 0),
      }));
      const snap = {
        id: `wk_${uid()}`,
        date,
        liquidCash: nextCash,
        etfCostBasis: nextEtf.reduce((s, x) => s + x.costBasis, 0),
        etfMarketValue: nextEtf.reduce((s, x) => s + x.marketValue, 0),
        otherCostBasis: nextOther.reduce((s, x) => s + x.costBasis, 0),
        otherMarketValue: nextOther.reduce((s, x) => s + x.marketValue, 0),
      };
      const filtered = prev.weeklySnapshots.filter((s) => s.date !== date);
      return {
        ...prev,
        liquidCash: nextCash,
        etfHoldings: nextEtf,
        otherInvestments: nextOther,
        weeklySnapshots: [...filtered, snap].sort((a, b) => a.date.localeCompare(b.date)),
      };
    });
    onClose();
  };

  return (
    <ModalShell title="每周理财资金更新" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs text-[var(--muted)]">
          录入各标的累计投入本金与最新市值，保存本周资产快照并同步至服务器。
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">快照日期</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">当前流动现金 (¥)</label>
            <input
              type="number"
              value={cash}
              onChange={(e) => setCash(e.target.value)}
              className={`${inputCls} font-mono-num`}
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="grid grid-cols-12 gap-2 text-[11px] text-[var(--muted)] px-1">
            <span className="col-span-4">核心 ETF 标的</span>
            <span className="col-span-4 text-right">累计本金 (¥)</span>
            <span className="col-span-4 text-right">当前市值 (¥)</span>
          </div>
          {liubai.etfHoldings.map((h) => (
            <div key={h.id} className="grid grid-cols-12 gap-2 items-center">
              <div className="col-span-4 text-xs font-medium text-[var(--ink)] truncate">{h.name}</div>
              <input
                type="number"
                value={etfMap[h.id]?.cost ?? ''}
                onChange={(e) =>
                  setEtfMap((prev) => ({ ...prev, [h.id]: { ...prev[h.id], cost: e.target.value } }))
                }
                className="col-span-4 px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs text-right font-mono-num text-[var(--ink)]"
              />
              <input
                type="number"
                value={etfMap[h.id]?.mv ?? ''}
                onChange={(e) =>
                  setEtfMap((prev) => ({ ...prev, [h.id]: { ...prev[h.id], mv: e.target.value } }))
                }
                className="col-span-4 px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs text-right font-mono-num font-semibold text-[var(--ink)]"
              />
            </div>
          ))}
        </div>

        {liubai.otherInvestments.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-[var(--line)]">
            <div className="text-[11px] text-[var(--muted)] px-1">其他理财（计划外标的）</div>
            {liubai.otherInvestments.map((o) => (
              <div key={o.id} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-4 text-xs font-medium text-[var(--ink)] truncate">{o.name}</div>
                <input
                  type="number"
                  value={otherMap[o.id]?.cost ?? ''}
                  onChange={(e) =>
                    setOtherMap((prev) => ({ ...prev, [o.id]: { ...prev[o.id], cost: e.target.value } }))
                  }
                  className="col-span-4 px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs text-right font-mono-num text-[var(--ink)]"
                />
                <input
                  type="number"
                  value={otherMap[o.id]?.mv ?? ''}
                  onChange={(e) =>
                    setOtherMap((prev) => ({ ...prev, [o.id]: { ...prev[o.id], mv: e.target.value } }))
                  }
                  className="col-span-4 px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs text-right font-mono-num font-semibold text-[var(--ink)]"
                />
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
          >
            保存本周理财快照
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface PaydayCalibrationModalProps {
  open: boolean;
  onClose: () => void;
  liubai: LiubaiState;
  onSave: (updater: (prev: LiubaiState) => LiubaiState) => void;
}

export const PaydayCalibrationModal: React.FC<PaydayCalibrationModalProps> = ({
  open,
  onClose,
  liubai,
  onSave,
}) => {
  const portfolio = calcPortfolioSummary(liubai);
  const { cycle, totalLogged, resaleIncome } = calcCycleSpending(liubai);
  const lastRecord = liubai.paydayRecords[liubai.paydayRecords.length - 1];

  const [paydayDate, setPaydayDate] = useState(cycle.nextPayday);
  const [salary, setSalary] = useState(String(liubai.settings.lastSalary));
  const [extraIncome, setExtraIncome] = useState('0');
  const [cashAfter, setCashAfter] = useState(String(liubai.liquidCash + liubai.settings.lastSalary));
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    setPaydayDate(cycle.nextPayday);
    setSalary(String(liubai.settings.lastSalary));
    setExtraIncome('0');
    setCashAfter(String(Math.max(0, liubai.liquidCash + liubai.settings.lastSalary - 4000)));
    setNote('');
  }, [open, cycle.nextPayday, liubai.liquidCash, liubai.settings.lastSalary]);

  if (!open) return null;

  const prevCash = lastRecord ? lastRecord.liquidCashAfter : liubai.liquidCash;
  const prevInvestCost = lastRecord ? lastRecord.totalInvestCost : portfolio.totalInvestCost;
  const netInvestAdded = portfolio.totalInvestCost - prevInvestCost;
  const salaryNum = Math.max(0, Number(salary) || 0);
  const extraNum = Math.max(0, Number(extraIncome) || 0);
  const cashAfterNum = Math.max(0, Number(cashAfter) || 0);
  const inferredEssential = prevCash + salaryNum + extraNum + resaleIncome - cashAfterNum - netInvestAdded - totalLogged;
  const totalIn = salaryNum + extraNum;
  const savingsRate = totalIn > 0 ? (totalIn - totalLogged - Math.max(0, inferredEssential)) / totalIn : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave((prev) => ({
      ...prev,
      liquidCash: cashAfterNum,
      settings: {
        ...prev.settings,
        lastSalary: salaryNum,
      },
      paydayRecords: [
        ...prev.paydayRecords,
        {
          id: `pay_${uid()}`,
          paydayDate,
          cycleStart: cycle.startDate,
          cycleEnd: cycle.endDate,
          salary: salaryNum,
          extraIncome: extraNum,
          liquidCashAfter: cashAfterNum,
          totalInvestCost: portfolio.totalInvestCost,
          totalInvestMarketValue: portfolio.totalInvestMarket,
          loggedSpending: totalLogged,
          resaleIncome,
          inferredEssential,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      ].sort((a, b) => a.paydayDate.localeCompare(b.paydayDate)),
    }));
    onClose();
  };

  return (
    <ModalShell title="发薪日资金池校准" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs text-[var(--muted)]">
          每月 15 日发薪（遇双休提前至周五），只需录入发薪后现金总额即可反推吃饭/交通等隐形刚需开销。
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">本次发薪日期</label>
            <input type="date" value={paydayDate} onChange={(e) => setPaydayDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">本月实发工资 (¥)</label>
            <input
              type="number"
              required
              value={salary}
              onChange={(e) => setSalary(e.target.value)}
              className={`${inputCls} font-mono-num`}
            />
          </div>
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">发薪后实际流动现金总额 (¥)</label>
            <input
              type="number"
              required
              value={cashAfter}
              onChange={(e) => setCashAfter(e.target.value)}
              className={`${inputCls} font-mono-num font-semibold`}
            />
          </div>
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">其他收入（奖金 / 报销）</label>
            <input
              type="number"
              value={extraIncome}
              onChange={(e) => setExtraIncome(e.target.value)}
              className={`${inputCls} font-mono-num`}
            />
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] space-y-1.5 text-xs font-mono-num">
          <div className="font-sans font-semibold text-[var(--ink)] mb-1">实时资金流反推明细</div>
          <div className="flex justify-between text-[var(--soft-ink)]">
            <span className="font-sans">上次校准后流动现金</span>
            <span>{formatCurrency(prevCash)}</span>
          </div>
          <div className="flex justify-between text-[var(--soft-ink)]">
            <span className="font-sans">+ 本次实发工资与其他收入</span>
            <span>+{formatCurrency(salaryNum + extraNum)}</span>
          </div>
          {resaleIncome > 0 && (
            <div className="flex justify-between text-[var(--soft-ink)]">
              <span className="font-sans">+ 本周期二手回血</span>
              <span>+{formatCurrency(resaleIncome)}</span>
            </div>
          )}
          <div className="flex justify-between text-[var(--soft-ink)]">
            <span className="font-sans">− 本周期理财净投入本金</span>
            <span>−{formatCurrency(netInvestAdded)}</span>
          </div>
          <div className="flex justify-between text-[var(--soft-ink)]">
            <span className="font-sans">− 本周期 Part 1~4 主动支出</span>
            <span>−{formatCurrency(totalLogged)}</span>
          </div>
          <div className="flex justify-between text-[var(--soft-ink)]">
            <span className="font-sans">− 发薪后实际流动现金</span>
            <span>−{formatCurrency(cashAfterNum)}</span>
          </div>
          <div className="pt-2 mt-1 border-t border-[var(--line)] flex justify-between items-baseline">
            <span className="font-sans font-semibold text-[var(--ink)]">反推本周期隐形刚需</span>
            <span className="text-base font-semibold text-[var(--accent-deep)]">
              {formatCurrency(inferredEssential)}
            </span>
          </div>
          <div className="flex justify-between text-[11px] text-[var(--muted)]">
            <span className="font-sans">吃饭 / 交通 / 水电房租等未记日常消费</span>
            <span className="text-[var(--accent-secondary)] font-semibold">
              周期储蓄率 {formatPercent(savingsRate, 1)}
            </span>
          </div>
        </div>

        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">备注（可选）</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="例如：本月有体检或节假日出行"
            className={inputCls}
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
          >
            确认校准并开启新周期
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface AddLongTermModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (updater: (prev: LiubaiState) => LiubaiState) => void;
}

export const AddLongTermModal: React.FC<AddLongTermModalProps> = ({ open, onClose, onSave }) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState(LIUBAI_LONGTERM_CATEGORIES[0]);
  const [price, setPrice] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(today());
  const [isLegacy, setIsLegacy] = useState(false);
  const [note, setNote] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !price) return;
    onSave((prev) => ({
      ...prev,
      longTermItems: [
        {
          id: `lt_${uid()}`,
          name: name.trim(),
          category,
          price: Math.max(0, Number(price) || 0),
          purchaseDate,
          status: 'active',
          isLegacy,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
        ...prev.longTermItems,
      ],
    }));
    setName('');
    setPrice('');
    setNote('');
    setIsLegacy(false);
    onClose();
  };

  return (
    <ModalShell title="记录长期主义物品" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">物品名称</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="如：人体工学椅 / 羊绒大衣 / 咖啡机"
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">购入金额 (¥)</label>
            <input
              type="number"
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="0"
              className={`${inputCls} font-mono-num`}
            />
          </div>
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">购入日期</label>
            <input
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1.5">分类</label>
          <div className="flex flex-wrap gap-1.5">
            {LIUBAI_LONGTERM_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  category === cat
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--soft-ink)] hover:text-[var(--ink)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] cursor-pointer">
          <input
            type="checkbox"
            checked={isLegacy}
            onChange={(e) => setIsLegacy(e.target.checked)}
            className="mt-0.5 accent-[var(--accent)]"
          />
          <span className="text-xs text-[var(--soft-ink)]">
            <strong className="text-[var(--ink)] block">这是历史存量旧物（补录）</strong>
            勾选后仅实时计算日均成本，不会计入本发薪周期的新增消费。
          </span>
        </label>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">使用心得（可选）</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="例如：预计稳定使用 5 年"
            className={inputCls}
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
          >
            保存物品
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface RetireLongTermModalProps {
  item: LongTermItem | null;
  onClose: () => void;
  onSave: (updater: (prev: LiubaiState) => LiubaiState) => void;
}

export const RetireLongTermModal: React.FC<RetireLongTermModalProps> = ({ item, onClose, onSave }) => {
  const [retiredDate, setRetiredDate] = useState(today());
  const [resaleAmount, setResaleAmount] = useState('0');

  useEffect(() => {
    if (item) {
      setRetiredDate(today());
      setResaleAmount('0');
    }
  }, [item]);

  if (!item) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resale = Math.max(0, Number(resaleAmount) || 0);
    onSave((prev) => ({
      ...prev,
      longTermItems: prev.longTermItems.map((x) =>
        x.id === item.id ? { ...x, status: 'retired', retiredDate, resaleAmount: resale } : x,
      ),
    }));
    onClose();
  };

  return (
    <ModalShell title={`退役归档 · ${item.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <p className="text-xs text-[var(--muted)]">
          原购入价 <span className="font-mono-num">{formatCurrency(item.price)}</span>，填写闲鱼/二手回血金额后自动冻结净日均成本。
        </p>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">退役日期</label>
          <input
            type="date"
            value={retiredDate}
            onChange={(e) => setRetiredDate(e.target.value)}
            className={inputCls}
          />
        </div>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">二手回血金额 (¥)</label>
          <input
            type="number"
            value={resaleAmount}
            onChange={(e) => setResaleAmount(e.target.value)}
            placeholder="没有卖出填 0"
            className={`${inputCls} font-mono-num`}
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
          >
            确认退役并重算净成本
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface AddEmotionModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (updater: (prev: LiubaiState) => LiubaiState) => void;
}

export const AddEmotionModal: React.FC<AddEmotionModalProps> = ({ open, onClose, onSave }) => {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [trigger, setTrigger] = useState(LIUBAI_EMOTION_TRIGGERS[0]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !amount) return;
    onSave((prev) => ({
      ...prev,
      emotionalExpenses: [
        {
          id: `emo_${uid()}`,
          name: name.trim(),
          amount: Math.max(0, Number(amount) || 0),
          date,
          trigger,
          review: 'pending',
        },
        ...prev.emotionalExpenses,
      ],
    }));
    setName('');
    setAmount('');
    onClose();
  };

  return (
    <ModalShell title="记录情绪消费" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <p className="text-xs text-[var(--muted)]">满 7 天后自动提示回访，检验这笔消费是否带来了持久快乐。</p>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">买了什么</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="如：手冲咖啡 / 甜品 / 盲盒摆件"
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">金额 (¥)</label>
            <input
              type="number"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${inputCls} font-mono-num`}
            />
          </div>
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">日期</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1.5">当时的情绪诱因</label>
          <div className="flex flex-wrap gap-1.5">
            {LIUBAI_EMOTION_TRIGGERS.map((tr) => (
              <button
                key={tr}
                type="button"
                onClick={() => setTrigger(tr)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  trigger === tr
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--soft-ink)] hover:text-[var(--ink)]'
                }`}
              >
                {tr}
              </button>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
          >
            记入情绪消费
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface AddGrowthModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (updater: (prev: LiubaiState) => LiubaiState) => void;
}

export const AddGrowthModal: React.FC<AddGrowthModalProps> = ({ open, onClose, onSave }) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState(LIUBAI_GROWTH_CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(today());

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !amount) return;
    onSave((prev) => ({
      ...prev,
      selfGrowthItems: [
        {
          id: `sg_${uid()}`,
          name: name.trim(),
          category,
          amount: Math.max(0, Number(amount) || 0),
          purchaseDate,
          status: 'not_started',
        },
        ...prev.selfGrowthItems,
      ],
    }));
    setName('');
    setAmount('');
    onClose();
  };

  return (
    <ModalShell title="记录自我提升投资" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <p className="text-xs text-[var(--muted)]">超过 30 天仍未开始会自动亮起吃灰提醒，帮自己克制“囤课焦虑”。</p>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">项目名称</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="如：《原则》 / 英语口语课 / 健身季卡"
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">投入金额 (¥)</label>
            <input
              type="number"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${inputCls} font-mono-num`}
            />
          </div>
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">购入日期</label>
            <input
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1.5">类别</label>
          <div className="flex flex-wrap gap-1.5">
            {LIUBAI_GROWTH_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  category === cat
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--soft-ink)] hover:text-[var(--ink)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
          >
            保存自我投资
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface AddCoolingModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (updater: (prev: LiubaiState) => LiubaiState) => void;
}

export const AddCoolingModal: React.FC<AddCoolingModalProps> = ({ open, onClose, onSave }) => {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [targetPart, setTargetPart] = useState<CoolingTargetPart>('emotion');
  const [coolingDays, setCoolingDays] = useState(7);
  const [reason, setReason] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !price) return;
    onSave((prev) => ({
      ...prev,
      coolingItems: [
        {
          id: `cool_${uid()}`,
          name: name.trim(),
          price: Math.max(0, Number(price) || 0),
          targetPart,
          coolingDays,
          createdDate: today(),
          ...(reason.trim() ? { reason: reason.trim() } : {}),
          status: 'cooling',
        },
        ...prev.coolingItems,
      ],
    }));
    setName('');
    setPrice('');
    setReason('');
    onClose();
  };

  return (
    <ModalShell title="放入冷静箱 · 愿望单" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <p className="text-xs text-[var(--muted)]">
          真正需要的物品经得起等待。到期后如果不想买了，将计入你的「累计成功省下」战绩。
        </p>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">想买什么</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="如：降噪耳机 / 新款运动鞋 / 桌面摆件"
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">预估价格 (¥)</label>
            <input
              type="number"
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className={`${inputCls} font-mono-num`}
            />
          </div>
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">冷静天数</label>
            <div className="grid grid-cols-3 gap-1.5">
              {[3, 7, 14].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setCoolingDays(d)}
                  className={`py-2 rounded-lg text-xs font-medium font-mono-num ${
                    coolingDays === d
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-[var(--surface-subtle)] text-[var(--soft-ink)]'
                  }`}
                >
                  {d}天
                </button>
              ))}
            </div>
          </div>
        </div>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1.5">若最终买入，拟归入</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                ['longterm', '长期主义'],
                ['emotion', '情绪消费'],
                ['growth', '自我提升'],
                ['experience', '人生体验'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTargetPart(k)}
                className={`py-2 rounded-lg text-xs font-medium ${
                  targetPart === k
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--soft-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">此刻为什么想买（可选）</label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="例如：刷测评被种草 / 确实能提升通勤体验"
            className={inputCls}
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
          >
            锁进冷静箱
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface AddOtherInvestmentModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (updater: (prev: LiubaiState) => LiubaiState) => void;
}

export const AddOtherInvestmentModal: React.FC<AddOtherInvestmentModalProps> = ({ open, onClose, onSave }) => {
  const [name, setName] = useState('');
  const [costBasis, setCostBasis] = useState('');
  const [marketValue, setMarketValue] = useState('');
  const [note, setNote] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const cb = Math.max(0, Number(costBasis) || 0);
    const mv = marketValue === '' ? cb : Math.max(0, Number(marketValue) || 0);
    onSave((prev) => ({
      ...prev,
      otherInvestments: [
        ...prev.otherInvestments,
        {
          id: `oth_${uid()}`,
          name: name.trim(),
          costBasis: cb,
          marketValue: mv,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      ],
    }));
    setName('');
    setCostBasis('');
    setMarketValue('');
    setNote('');
    onClose();
  };

  return (
    <ModalShell title="添加其他理财（计划外标的）" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <p className="text-xs text-[var(--muted)]">计入总资金池与总理财盈亏，但不会干扰核心 ETF 组合的内部偏离度。</p>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">标的名称</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="如：黄金 ETF / 纯债基金 / 可转债"
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">投入本金 (¥)</label>
            <input
              type="number"
              required
              value={costBasis}
              onChange={(e) => setCostBasis(e.target.value)}
              className={`${inputCls} font-mono-num`}
            />
          </div>
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">当前市值 (¥)</label>
            <input
              type="number"
              value={marketValue}
              onChange={(e) => setMarketValue(e.target.value)}
              placeholder="默认同本金"
              className={`${inputCls} font-mono-num`}
            />
          </div>
        </div>
        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">备注（可选）</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="例如：避险底仓 / 稳健债基"
            className={inputCls}
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
          >
            保存标的
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface EditEtfPlanModalProps {
  open: boolean;
  onClose: () => void;
  liubai: LiubaiState;
  onSave: (updater: (prev: LiubaiState) => LiubaiState) => void;
}

export const EditEtfPlanModal: React.FC<EditEtfPlanModalProps> = ({ open, onClose, liubai, onSave }) => {
  const [targetAmounts, setTargetAmounts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const map: Record<string, string> = {};
    liubai.etfHoldings.forEach((h) => {
      map[h.id] = String(h.targetAmount);
    });
    setTargetAmounts(map);
  }, [open, liubai]);

  if (!open) return null;

  const totalTarget = liubai.etfHoldings.reduce((s, h) => s + Math.max(0, Number(targetAmounts[h.id]) || 0), 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const safeTotal = Math.max(1000, totalTarget);
    onSave((prev) => {
      const nextHoldings = prev.etfHoldings.map((h) => ({
        ...h,
        targetAmount: Math.max(0, Number(targetAmounts[h.id]) || 0),
      }));
      const nextCats = prev.etfCategories.map((c) => {
        const sum = nextHoldings.filter((h) => h.categoryId === c.id).reduce((acc, h) => acc + h.targetAmount, 0);
        return { ...c, targetRatio: safeTotal > 0 ? sum / safeTotal : 0 };
      });
      return {
        ...prev,
        settings: { ...prev.settings, etfTotalTarget: safeTotal },
        etfHoldings: nextHoldings,
        etfCategories: nextCats,
      };
    });
    onClose();
  };

  return (
    <ModalShell title="调整 ETF 组合目标配置" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center justify-between text-xs p-3 rounded-xl border border-[var(--line)] bg-[var(--surface)]">
          <span className="text-[var(--soft-ink)]">当前目标总预算</span>
          <span className="font-mono-num font-semibold text-sm text-[var(--ink)]">
            {formatCurrency(totalTarget)}
          </span>
        </div>
        <div className="space-y-2.5">
          {liubai.etfHoldings.map((h) => {
            const val = Math.max(0, Number(targetAmounts[h.id]) || 0);
            const ratio = totalTarget > 0 ? val / totalTarget : 0;
            return (
              <div key={h.id} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-5">
                  <div className="text-xs font-medium text-[var(--ink)]">{h.name}</div>
                  <div className="text-[11px] text-[var(--muted)] font-mono-num">
                    占比 {formatPercent(ratio, 1)}
                  </div>
                </div>
                <input
                  type="number"
                  value={targetAmounts[h.id] ?? ''}
                  onChange={(e) => setTargetAmounts((prev) => ({ ...prev, [h.id]: e.target.value }))}
                  className="col-span-7 px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs text-right font-mono-num text-[var(--ink)]"
                />
              </div>
            );
          })}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
          >
            保存目标配置
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface AddExperienceModalProps {
  open: boolean;
  onClose: () => void;
  defaultStatus?: ExperienceStatus;
  onSave: (updater: (prev: LiubaiState) => LiubaiState) => void;
}

export const AddExperienceModal: React.FC<AddExperienceModalProps> = ({
  open,
  onClose,
  defaultStatus = 'completed',
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(LIUBAI_EXPERIENCE_CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [status, setStatus] = useState<ExperienceStatus>(defaultStatus);
  const [companions, setCompanions] = useState('');
  const [rating, setRating] = useState(5);
  const [memoryDividend, setMemoryDividend] = useState('');

  useEffect(() => {
    if (!open) return;
    setStatus(defaultStatus);
    setDate(today());
  }, [open, defaultStatus]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave((prev) => ({
      ...prev,
      lifeExperiences: [
        {
          id: `exp_${uid()}`,
          title: title.trim(),
          category,
          amount: Math.max(0, Number(amount) || 0),
          date,
          status,
          ...(companions.trim() ? { companions: companions.trim() } : {}),
          ...(memoryDividend.trim() ? { memoryDividend: memoryDividend.trim() } : {}),
          ...(status === 'completed' ? { rating } : {}),
        },
        ...prev.lifeExperiences,
      ],
    }));
    setTitle('');
    setAmount('');
    setCompanions('');
    setMemoryDividend('');
    setRating(5);
    onClose();
  };

  return (
    <ModalShell title="记录人生体验 · Life is about experience" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <p className="text-xs text-[var(--muted)]">
          好的经历会持续产生记忆复利。把每月留给自己的预算，认真花在真正滋养生命的人与事上。
        </p>

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['completed', '已体验 · 存入记忆复利'],
              ['wishlist', '体验心愿单 · 计划出发'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setStatus(k)}
              className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                status === k
                  ? 'bg-[var(--accent)] text-white'
                  : 'bg-[var(--surface-subtle)] text-[var(--soft-ink)] hover:text-[var(--ink)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">体验主题</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="如：周末去海边看日出 / 听一场交响乐 / 请父母吃一顿好饭"
            className={inputCls}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">
              {status === 'completed' ? '投入金额 (¥)' : '预估预算 (¥)'}
            </label>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className={`${inputCls} font-mono-num`}
            />
          </div>
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">
              {status === 'completed' ? '体验日期' : '预计日期'}
            </label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </div>
        </div>

        <div>
          <label className="text-xs text-[var(--muted)] block mb-1.5">体验维度</label>
          <div className="flex flex-wrap gap-1.5">
            {LIUBAI_EXPERIENCE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  category === cat
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--soft-ink)] hover:text-[var(--ink)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">同行人（可选）</label>
            <input
              type="text"
              value={companions}
              onChange={(e) => setCompanions(e.target.value)}
              placeholder="如：独处 / 家人 / 挚友"
              className={inputCls}
            />
          </div>
          {status === 'completed' && (
            <div>
              <label className="text-xs text-[var(--muted)] block mb-1">回味指数</label>
              <div className="grid grid-cols-5 gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    className={`py-2 rounded-lg text-xs font-mono-num font-medium transition-colors ${
                      n <= rating
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--surface-subtle)] text-[var(--muted)]'
                    }`}
                  >
                    {n}★
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="text-xs text-[var(--muted)] block mb-1">
            {status === 'completed' ? '记忆复利 · 最值得留存的瞬间（可选）' : '为什么想拥有这段体验（可选）'}
          </label>
          <textarea
            rows={2}
            value={memoryDividend}
            onChange={(e) => setMemoryDividend(e.target.value)}
            placeholder={
              status === 'completed'
                ? '几年后再想起，依然会微笑的一个画面或感受...'
                : '这段经历会给未来的自己留下什么？'
            }
            className={`${inputCls} resize-none`}
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
          >
            {status === 'completed' ? '存入记忆复利库' : '加入体验心愿单'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
