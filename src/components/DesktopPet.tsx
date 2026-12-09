import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Fish,
  Heart,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import type { PetMood } from '../types/workbench';
import { calcDayScore, today } from '../utils/defaults';

type PetPose = 'idle' | 'sleepy' | 'praise' | 'celebrate' | 'angry' | 'pat' | 'drag';
type PetSkin = 'cinnamoroll' | 'doro' | 'hachiware' | 'usagi';

const PET_PREF_KEY = 'shiguang-pet-pref-v3';
const VALID_SKINS: PetSkin[] = ['cinnamoroll', 'doro', 'hachiware', 'usagi'];

const SKIN_LIST: Array<{ key: PetSkin; name: string; src: string }> = [
  { key: 'cinnamoroll', name: '玉桂狗', src: '/assets/pets/cinnamoroll.png' },
  { key: 'doro', name: 'Doro', src: '/assets/pets/doro.png' },
  { key: 'hachiware', name: '小八', src: '/assets/pets/hachiware.png' },
  { key: 'usagi', name: '乌萨奇', src: '/assets/pets/usagi.png' },
];

const SKIN_MAP: Record<PetSkin, { name: string; src: string }> = {
  cinnamoroll: { name: '玉桂狗', src: '/assets/pets/cinnamoroll.png' },
  doro: { name: 'Doro', src: '/assets/pets/doro.png' },
  hachiware: { name: '小八', src: '/assets/pets/hachiware.png' },
  usagi: { name: '乌萨奇', src: '/assets/pets/usagi.png' },
};

const SKIN_VOICE: Record<
  PetSkin,
  {
    switchLine: string;
    patLines: string[];
    feedLines: string[];
    idleLines: string[];
    dragLine: string;
    dropLine: string;
  }
> = {
  cinnamoroll: {
    switchLine: '玉桂狗飘过来啦，今天也要温柔自律哦～',
    patLines: ['大耳朵被摸得好舒服呀～今天继续加油！', '软乎乎充能完成！一起去完成小目标吧～', '累了就抬头远眺 20 秒，我在这儿等你！'],
    feedLines: ['哇是肉桂卷！香喷喷的，好感度 +3！', '谢谢投喂～你也记得按时好好吃饭哦！'],
    idleLines: ['飘在云朵上…中午吃啥呀…', '大耳朵摇啊摇…好困啊…', '喝口温水，保持清爽好心情～'],
    dragLine: '呼呼～大耳朵要扇起来飞走啦！',
    dropLine: '软绵绵降落成功，陪着你呢～',
  },
  doro: {
    switchLine: 'Doro 迈着小短腿来陪你自律啦！',
    patLines: ['嘿嘿…谢谢摸头，Doro 替你攒满今日好运！', '不许偷懒扣分哦，不然 Doro 要盯着你了！', '快去勾一项习惯，Doro 给你疯狂打 call！'],
    feedLines: ['哇是超甜的欧润吉！好感度 +3！', '啃啃啃…吃饱了 Doro 继续陪你冲分！'],
    idleLines: ['小短腿溜达中…中午吃啥…', '好困啊…要不微休 5 分钟？', '偷偷看你有没有在刷手机…'],
    dragLine: '呜哇！四条小短腿悬空啦！',
    dropLine: '啪叽落地，继续在这儿盯着你～',
  },
  hachiware: {
    switchLine: '小八报到！今天也能顺利搞定一切，好耶！',
    patLines: ['诶嘿嘿，谢谢摸头！竟然这么开心！', '一起加油吧！做完待办就能去抽盲盒啦！', '就算偶有小失误也没关系，马上拉回来就好！'],
    feedLines: ['哇！是超好吃的零食！好感度 +3，太棒了！', '咔滋咔滋…这就是幸福的味道吗！'],
    idleLines: ['中午吃啥…想吃拉面还是炒饭呢…', '好困啊…要不要做 5 分钟微休？', '竟然已经这么努力了，再坚持一下！'],
    dragLine: '呜哇——这是要飞去哪里呀！',
    dropLine: '安全着陆！继续一起努力吧！',
  },
  usagi: {
    switchLine: '呀哈！呜拉拉——乌萨奇登场！',
    patLines: ['呀哈！摸头充能完毕，冲冲冲！', '呜拉！快去打卡加分，呀哈！', '哈？别发呆啦，赶紧把待办清掉！'],
    feedLines: ['呀哈！！大口炫零食，好感度 +3！', '呜拉拉～吃饱了精力值拉满！'],
    idleLines: ['呜拉…中午吃啥…呀哈！', '哈？好困啊…动起来动起来！', '别躺着玩手机！呜拉拉！'],
    dragLine: '呀哈——呜拉拉拉起飞啦！',
    dropLine: '呀哈！稳稳落地！',
  },
};

interface PetPrefs {
  skin: PetSkin;
  collapsed: boolean;
  quietChatter: boolean;
  affection: number;
  pos: { x: number; y: number } | null;
}

function loadPetPrefs(): PetPrefs {
  try {
    const raw = localStorage.getItem(PET_PREF_KEY);
    if (!raw) {
      return { skin: 'cinnamoroll', collapsed: false, quietChatter: false, affection: 12, pos: null };
    }
    const parsed = JSON.parse(raw);
    const validPos =
      parsed.pos && typeof parsed.pos.x === 'number' && typeof parsed.pos.y === 'number'
        ? { x: parsed.pos.x, y: parsed.pos.y }
        : null;
    // Migrate removed 'gugugaga' cleanly to 'cinnamoroll' while preserving affection & position
    const skin: PetSkin = VALID_SKINS.includes(parsed.skin) ? parsed.skin : 'cinnamoroll';
    return {
      skin,
      collapsed: Boolean(parsed.collapsed),
      quietChatter: Boolean(parsed.quietChatter),
      affection: Math.max(0, Number(parsed.affection) || 0),
      pos: validPos,
    };
  } catch {
    return { skin: 'cinnamoroll', collapsed: false, quietChatter: false, affection: 12, pos: null };
  }
}

function getBondLevel(affection: number): { lv: number; title: string } {
  if (affection >= 160) return { lv: 5, title: '灵魂挚友' };
  if (affection >= 95) return { lv: 4, title: '自律拍档' };
  if (affection >= 48) return { lv: 3, title: '贴心小助' };
  if (affection >= 18) return { lv: 2, title: '摸鱼搭子' };
  return { lv: 1, title: '初次相遇' };
}

interface PetSpriteProps {
  skin: PetSkin;
  pose: PetPose;
  compact?: boolean;
}

const PetSprite: React.FC<PetSpriteProps> = ({ skin, pose, compact = false }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const meta = SKIN_MAP[skin];

  useEffect(() => {
    setImgFailed(false);
  }, [skin]);

  const sizeClass = compact
    ? 'w-9 h-9'
    : skin === 'cinnamoroll'
      ? 'w-[108px] h-[82px] sm:w-[118px] sm:h-[90px]'
      : 'w-[94px] h-[98px] sm:w-[104px] sm:h-[108px]';

  const moodFilter =
    pose === 'angry'
      ? 'drop-shadow(0 3px 8px rgba(196, 86, 86, 0.35)) saturate(1.08)'
      : pose === 'celebrate' || pose === 'praise'
        ? 'drop-shadow(0 4px 10px rgba(212, 168, 92, 0.32)) brightness(1.03)'
        : 'drop-shadow(0 4px 8px rgba(56, 53, 46, 0.14))';

  return (
    <div className={`relative flex items-center justify-center ${sizeClass}`}>
      {!imgFailed ? (
        <img
          src={meta.src}
          alt={meta.name}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          style={{ filter: moodFilter }}
          className="w-full h-full object-contain pointer-events-none select-none transition-[filter] duration-200"
        />
      ) : (
        <div className="w-full h-full rounded-full border border-[var(--line-strong)] bg-[var(--surface-strong)] flex items-center justify-center text-xs font-semibold text-[var(--ink)]">
          {meta.name}
        </div>
      )}

      {/* Expressive floating mood overlays on expanded pet */}
      {!compact && pose === 'angry' && (
        <svg
          viewBox="0 0 28 28"
          className="w-6 h-6 absolute -top-1 -right-0.5 pointer-events-none"
          aria-hidden="true"
        >
          <g stroke="#d45656" strokeWidth="2.8" strokeLinecap="round" fill="none">
            <path d="M8 8 Q13 14 8 20" />
            <path d="M20 8 Q15 14 20 20" />
            <path d="M9 6 Q14 11 19 6" />
            <path d="M9 22 Q14 17 19 22" />
          </g>
        </svg>
      )}

      {!compact && pose === 'pat' && (
        <svg
          viewBox="0 0 36 32"
          className="w-8 h-7 absolute -top-2 -right-1 pointer-events-none pet-heart-float"
          aria-hidden="true"
        >
          <path
            d="M18 11 C18 6.5, 24.5 5.5, 26.5 9.8 C28.5 5.5, 35 6.5, 35 11 C35 16.5, 26.5 22, 26.5 22 C26.5 22, 18 16.5, 18 11 Z"
            fill="#ee8c9b"
          />
          <path
            d="M4 17 C4 14.5, 7.8 13.8, 9 16.2 C10.2 13.8, 14 14.5, 14 17 C14 20.2, 9 23.4, 9 23.4 C9 23.4, 4 20.2, 4 17 Z"
            fill="#f5aeb9"
          />
        </svg>
      )}

      {!compact && (pose === 'praise' || pose === 'celebrate') && (
        <svg
          viewBox="0 0 32 32"
          className="w-7 h-7 absolute -top-2 -right-1 pointer-events-none animate-check-pop"
          aria-hidden="true"
        >
          <path
            d="M16 3 L18.4 11.6 L27 14 L18.4 16.4 L16 25 L13.6 16.4 L5 14 L13.6 11.6 Z"
            fill="#ecc166"
          />
          <circle cx="26" cy="6" r="2.2" fill="#89c9ee" />
        </svg>
      )}

      {!compact && pose === 'sleepy' && (
        <span className="absolute -top-2 right-0 text-[11px] font-mono-num font-bold text-[#6c8299] dark:text-[#a2bad1] pointer-events-none animate-pulse">
          Zzz
        </span>
      )}

      {!compact && pose === 'drag' && (
        <span className="absolute -top-2 right-0 text-xs font-bold text-[var(--danger)] pointer-events-none">
          !
        </span>
      )}
    </div>
  );
};

interface BubbleState {
  text: string;
  mood: PetMood | 'sleepy';
  delta?: number;
  ambient?: boolean;
}

export const DesktopPet: React.FC = () => {
  const { state, petEvent, triggerPet } = useWorkbench();
  const [prefs, setPrefs] = useState<PetPrefs>(() => loadPetPrefs());
  const [pose, setPose] = useState<PetPose>('idle');
  const [bubble, setBubble] = useState<BubbleState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const poseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    moved: boolean;
  } | null>(null);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const savePrefs = (next: PetPrefs) => {
    setPrefs(next);
    try {
      localStorage.setItem(PET_PREF_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const todaySummary = useMemo(() => {
    const t = today();
    const rec = state.habitScore.records[t];
    const snap = rec
      ? rec.scoreSnapshot || calcDayScore(rec, rec.appliedWeights, state.habitScore.rules, t, state.habitScore.records)
      : null;
    const pendingTasks = state.tasks.filter((x) => !x.deleted && !x.done && x.due === t).length;
    return { net: snap?.net ?? 0, pendingTasks };
  }, [state.habitScore, state.tasks]);

  const showBubble = (next: BubbleState, nextPose: PetPose, durationMs = 4800, poseMs = 2800) => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (poseTimerRef.current) clearTimeout(poseTimerRef.current);

    setPose(nextPose);
    setBubble(next);

    poseTimerRef.current = setTimeout(() => {
      setPose((cur) => (cur === 'drag' ? 'drag' : 'idle'));
    }, poseMs);

    hideTimerRef.current = setTimeout(() => {
      setBubble(null);
    }, durationMs);
  };

  // React to global pet events (score +/- , task complete, achievement, blind-box win)
  useEffect(() => {
    if (!petEvent) return;
    const mappedPose: PetPose =
      petEvent.mood === 'angry'
        ? 'angry'
        : petEvent.mood === 'celebrate'
          ? 'celebrate'
          : petEvent.mood === 'praise'
            ? 'praise'
            : petEvent.mood === 'poke'
              ? 'pat'
              : 'idle';

    showBubble(
      { text: petEvent.message, mood: petEvent.mood, delta: petEvent.delta, ambient: false },
      mappedPose,
      5000,
      2800,
    );

    if (petEvent.mood === 'praise' || petEvent.mood === 'celebrate') {
      const cur = prefsRef.current;
      savePrefs({ ...cur, affection: cur.affection + (petEvent.mood === 'celebrate' ? 3 : 1) });
    }
  }, [petEvent]);

  // Periodic ambient idle muttering customized by character & time of day
  useEffect(() => {
    if (prefs.collapsed || prefs.quietChatter) return;
    const id = window.setInterval(() => {
      if (dragging || menuOpen) return;
      const voice = SKIN_VOICE[prefsRef.current.skin];
      const hr = new Date().getHours();
      const lines = [...voice.idleLines];
      if (hr >= 11 && hr <= 13) {
        lines.unshift('中午吃啥…');
      } else if (hr >= 14 && hr <= 16) {
        lines.unshift('好困啊…要不去微休 5 分钟？');
      } else if (hr >= 22 || hr < 3) {
        lines.unshift('很晚啦…快换睡衣准备睡觉，熬夜要扣分的哦！');
      }
      if (todaySummary.pendingTasks > 0) {
        lines.push(`今天还有 ${todaySummary.pendingTasks} 条待办，先干掉最轻松的一条？`);
      }
      const picked = lines[Math.floor(Math.random() * lines.length)];
      showBubble({ text: picked, mood: 'sleepy', ambient: true }, 'sleepy', 4600, 4600);
    }, 52000);
    return () => window.clearInterval(id);
  }, [prefs.collapsed, prefs.quietChatter, dragging, menuOpen, todaySummary.pendingTasks]);

  // Clamp saved custom position on window resize
  useEffect(() => {
    const onResize = () => {
      const cur = prefsRef.current;
      if (!cur.pos) return;
      const maxX = Math.max(8, window.innerWidth - 130);
      const maxY = Math.max(8, window.innerHeight - 150);
      const clampedX = Math.min(Math.max(8, cur.pos.x), maxX);
      const clampedY = Math.min(Math.max(8, cur.pos.y), maxY);
      if (clampedX !== cur.pos.x || clampedY !== cur.pos.y) {
        savePrefs({ ...cur, pos: { x: clampedX, y: clampedY } });
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handlePat = () => {
    setMenuOpen(false);
    const nextAffection = prefs.affection + 2;
    savePrefs({ ...prefs, affection: nextAffection });
    const voice = SKIN_VOICE[prefs.skin];
    const pool = [
      ...voice.patLines,
      todaySummary.pendingTasks > 0
        ? `今日还有 ${todaySummary.pendingTasks} 条待办，先挑最小的一件收尾吧！`
        : '今日待办全清啦！好感度 +2，奖励自己微休 5 分钟～',
      todaySummary.net >= 10
        ? `今天已经净赚 +${todaySummary.net} 分啦，太强了继续保持！`
        : `今天目前净得分 ${todaySummary.net} 分，快去勾一项习惯让我夸你！`,
    ];
    showBubble({ text: pool[Math.floor(Math.random() * pool.length)], mood: 'poke' }, 'pat', 4200, 2200);
  };

  const handleFeed = () => {
    setMenuOpen(false);
    const nextAffection = prefs.affection + 3;
    savePrefs({ ...prefs, affection: nextAffection });
    const snacks = SKIN_VOICE[prefs.skin].feedLines;
    showBubble({ text: snacks[Math.floor(Math.random() * snacks.length)], mood: 'praise' }, 'celebrate', 4400, 2400);
  };

  // Pointer drag-anywhere handler
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: rect.left,
      origTop: rect.top,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < 7) return;

    if (!d.moved) {
      d.moved = true;
      setDragging(true);
      setMenuOpen(false);
      setPose('drag');
      setBubble({ text: SKIN_VOICE[prefsRef.current.skin].dragLine, mood: 'poke', ambient: true });
    }

    const maxX = Math.max(8, window.innerWidth - 130);
    const maxY = Math.max(8, window.innerHeight - 150);
    const nextX = Math.min(Math.max(8, d.origLeft + dx), maxX);
    const nextY = Math.min(Math.max(8, d.origTop + dy), maxY);
    setPrefs((prev) => ({ ...prev, pos: { x: nextX, y: nextY } }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (d.moved) {
      setDragging(false);
      savePrefs(prefsRef.current);
      showBubble({ text: SKIN_VOICE[prefsRef.current.skin].dropLine, mood: 'idle', ambient: true }, 'idle', 2600, 1200);
    } else {
      handlePat();
    }
  };

  const bond = getBondLevel(prefs.affection);

  const motionClass = dragging
    ? 'pet-drag'
    : pose === 'angry'
      ? 'pet-angry'
      : pose === 'celebrate'
        ? 'pet-celebrate'
        : pose === 'praise' || pose === 'pat'
          ? 'pet-praise'
          : 'pet-idle';

  const bubbleStyleClass = bubble?.ambient
    ? 'rounded-full border border-[#5d685c]/45 bg-[#d6dcd0]/95 dark:bg-[#373d36]/95 text-[#30362f] dark:text-[#e6ebe2] px-3.5 py-1.5 shadow-md'
    : bubble?.mood === 'angry'
      ? 'rounded-2xl rounded-br-sm border border-[var(--danger)]/55 bg-[var(--surface-strong)] text-[var(--ink)] px-3 py-2 shadow-lg'
      : bubble?.mood === 'celebrate'
        ? 'rounded-2xl rounded-br-sm border border-[var(--accent)]/60 bg-[var(--surface-strong)] text-[var(--ink)] px-3 py-2 shadow-lg'
        : 'rounded-2xl rounded-br-sm border border-[var(--line-strong)] bg-[var(--surface-strong)] text-[var(--ink)] px-3 py-2 shadow-lg';

  const positionStyle: React.CSSProperties | undefined =
    !prefs.collapsed && prefs.pos
      ? { left: `${prefs.pos.x}px`, top: `${prefs.pos.y}px`, right: 'auto', bottom: 'auto' }
      : undefined;

  return (
    <div
      ref={containerRef}
      style={positionStyle}
      className={`no-print fixed z-40 flex flex-col items-end gap-1.5 select-none pointer-events-none ${
        !prefs.collapsed && prefs.pos ? '' : 'bottom-[68px] md:bottom-5 right-3 md:right-5'
      }`}
    >
      {/* Speech / Thought Bubble */}
      {bubble && (
        <div
          onClick={() => setBubble(null)}
          role="status"
          aria-live="polite"
          className={`pointer-events-auto animate-bubble-pop max-w-[228px] sm:max-w-[258px] text-xs leading-relaxed cursor-pointer ${bubbleStyleClass}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 font-medium">
              {typeof bubble.delta === 'number' && bubble.delta !== 0 && (
                <span
                  className={`font-mono-num text-[11px] font-bold mr-1.5 ${
                    bubble.delta > 0 ? 'text-[var(--accent-secondary)]' : 'text-[var(--danger)]'
                  }`}
                >
                  {bubble.delta > 0 ? `+${bubble.delta}` : bubble.delta}
                </span>
              )}
              <span>{bubble.text}</span>
            </div>
            {!bubble.ambient && <X className="w-3 h-3 text-[var(--muted)] shrink-0 mt-0.5" />}
          </div>
        </div>
      )}

      {/* Quick Popover Menu (Bond Level + Care Actions + 4 Image-Faithful Skins) */}
      {menuOpen && !prefs.collapsed && (
        <div className="pointer-events-auto rounded-xl border border-[var(--line-strong)] bg-[var(--surface-strong)]/95 backdrop-blur-md p-2.5 shadow-lg space-y-2.5 w-[232px]">
          <div className="flex items-center justify-between text-[11px] border-b border-[var(--line)] pb-1.5">
            <span className="font-semibold text-[var(--ink)]">
              Lv.{bond.lv} {bond.title}
            </span>
            <span className="font-mono-num text-[var(--muted)]">好感 {prefs.affection}</span>
          </div>

          {/* Care Actions */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handlePat}
              className="min-h-[34px] px-2 py-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center gap-1"
            >
              <Heart className="w-3 h-3 text-[var(--accent)]" /> 摸头
            </button>
            <button
              type="button"
              onClick={handleFeed}
              className="min-h-[34px] px-2 py-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center gap-1"
            >
              <Fish className="w-3 h-3 text-[var(--accent-secondary)]" /> 投喂
            </button>
          </div>

          {/* 4 Character Skins with Mini Thumbnails */}
          <div className="space-y-1">
            <div className="text-[10px] text-[var(--muted)]">切换桌宠形象</div>
            <div className="grid grid-cols-2 gap-1.5">
              {SKIN_LIST.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => {
                    savePrefs({ ...prefs, skin: s.key });
                    setMenuOpen(false);
                    triggerPet('poke', SKIN_VOICE[s.key].switchLine);
                  }}
                  className={`min-h-[36px] px-2 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 border ${
                    prefs.skin === s.key
                      ? 'bg-[var(--ink)] text-[var(--surface-strong)] border-[var(--ink)]'
                      : 'bg-[var(--surface)] text-[var(--soft-ink)] border-[var(--line)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <img
                    src={s.src}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 object-contain shrink-0"
                  />
                  <span>{s.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Quiet Mode & Reset Position */}
          <div className="flex items-center justify-between gap-1 pt-1 border-t border-[var(--line)]">
            <button
              type="button"
              onClick={() => savePrefs({ ...prefs, quietChatter: !prefs.quietChatter })}
              className="min-h-[30px] px-2 py-1 rounded-lg text-[11px] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1"
            >
              {prefs.quietChatter ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              <span>{prefs.quietChatter ? '已静默闲聊' : '闲聊开启'}</span>
            </button>
            {prefs.pos && (
              <button
                type="button"
                onClick={() => {
                  savePrefs({ ...prefs, pos: null });
                  setMenuOpen(false);
                }}
                className="min-h-[30px] px-2 py-1 rounded-lg text-[11px] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> 归位
              </button>
            )}
          </div>
        </div>
      )}

      {/* Collapsed vs Expanded Pet Dock */}
      {prefs.collapsed ? (
        <button
          type="button"
          onClick={() => savePrefs({ ...prefs, collapsed: false })}
          aria-label="展开桌宠"
          title="展开桌宠"
          className={`pointer-events-auto w-12 h-12 rounded-full border border-[var(--line-strong)] bg-[var(--surface-strong)]/95 backdrop-blur-sm shadow-md flex items-center justify-center hover:scale-105 transition-transform ${motionClass}`}
        >
          <PetSprite skin={prefs.skin} pose={pose} compact />
        </button>
      ) : (
        <div className="pointer-events-auto relative group flex flex-col items-end">
          {/* Compact Top-Right Controls */}
          <div className="flex items-center gap-1 mb-0.5 opacity-85 group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="打开桌宠互动菜单"
              title="摸头 · 投喂 · 切换形象"
              className="h-6 px-2 rounded-md border border-[var(--line)] bg-[var(--surface-strong)]/92 text-[10px] text-[var(--soft-ink)] hover:text-[var(--ink)] inline-flex items-center gap-1 shadow-xs"
            >
              <Sparkles className="w-2.5 h-2.5 text-[var(--accent-deep)]" />
              <span>互动</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                savePrefs({ ...prefs, collapsed: true });
              }}
              aria-label="收起桌宠"
              title="收起桌宠"
              className="w-6 h-6 rounded-md border border-[var(--line)] bg-[var(--surface-strong)]/92 text-[var(--muted)] hover:text-[var(--ink)] inline-flex items-center justify-center shadow-xs"
            >
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>

          {/* Draggable & Interactive Pet Stage */}
          <div
            role="button"
            tabIndex={0}
            aria-label="点击摸头或按住拖拽桌宠"
            title="点我摸头 · 按住可自由拖拽 · 加分夸赞 / 扣分生气"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handlePat();
              }
            }}
            style={{ touchAction: 'none' }}
            className={`relative rounded-2xl p-0.5 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              dragging ? 'cursor-grabbing scale-105' : 'cursor-grab hover:scale-[1.04]'
            } transition-transform ${motionClass}`}
          >
            <PetSprite skin={prefs.skin} pose={pose} />
          </div>
        </div>
      )}
    </div>
  );
};
