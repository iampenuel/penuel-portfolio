// Times are milliseconds of visible chat time. Only the active chat owns this state.
export type Outcome = 'clean' | 'recovered' | 'let-in';
export type InitialOutcome = Exclude<Outcome, 'clean'> | 'direct' | 'corrected';

export function initialOutcome(chat: Pick<ChatState, 'result' | 'corrected'>): InitialOutcome {
  if (chat.result !== 'clean') return chat.result;
  return chat.corrected ? 'corrected' : 'direct';
}
type Clue = '' | 'bear' | 'bears';
export type Message = { body: string; at: number; dots: number; key: Clue; mine: boolean; ack?: boolean };
export type ChatState = {
  messages: Message[];
  reduce: boolean;
  greeted: boolean;
  misses: number;
  result: Outcome;
  corrected: boolean;
  lock: number;
  through: boolean;
  reveal: number;
};
const text = (body: string, at: number, dots = 0, key: Clue = '', mine = false): Message => ({
  body,
  at,
  dots,
  key,
  mine
});
// Trim pauses and typing by 12% while leaving visitors in control of the last screen.
const pace = (ms: number) => Math.round(ms * 0.88);
const opening = () =>
  [
    text('Hey, I’m Penuel’s pixel twin.', 830, 590),
    text('He builds AI tools for healthcare.\nI’m head of security.', 2640, 930),
    text('Don’t tell Penuel I told you, but\nthe password is bear.', 5010, 1020, 'bear'),
    text('Type it in. Act natural.', 7040, 770)
  ].map((m) => ({ ...m, at: pace(m.at), dots: pace(m.dots) }));
export function create(reduce = false): ChatState {
  const messages = opening();
  if (reduce)
    messages.forEach((m) => {
      m.at = 0;
      m.dots = 0;
    });
  return {
    messages,
    reduce,
    greeted: false,
    misses: 0,
    result: 'clean',
    corrected: false,
    lock: 0,
    through: false,
    reveal: Infinity
  };
}
export function coded(input: string) {
  const s = input
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/^["“”‘’'«»]+|["“”‘’'«»]+$/gu, '');
  if (s === '🐻🐻') return 'bears';
  if (s === '🐻') return 'bear';
  return s.replace(/[\s.!?,’'\-]/g, '');
}
// Match simple greetings only. A typo like "bear2" must remain a guess.
function greeting(value: string) {
  const words = value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{S}\p{Emoji_Modifier}\uFE0F\u200D]/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  if (!words) return /[👋🙋🤝🤗😊🙂😄]/u.test(value);
  return /^(?:hi+|hey+|hello+|hiya|howdy|yo+|sup|hola|bonjour|salut|greetings|good (?:morning|afternoon|evening)|what s up|whats up|how are you)(?: (?:there|pixel|penuel|pixel penuel|man|everyone|friend|bro|security))?(?: (?:how are you|what s up|whats up))?$/.test(
    words
  );
}
export function submit(state: ChatState, value: string, t: number) {
  if (state.through || !value.trim()) return false;
  const typed = value.trim(),
    word = coded(typed);
  const hello = !state.corrected && !state.misses && greeting(typed);
  const [intro, role, clue, nudge] = opening();
  const reply = text(typed, t, 0, '', true);
  if (hello && state.greeted) {
    // A second wave shouldn't delay or duplicate a hint that's already queued.
    const next = state.messages.findIndex((m) => m.at > t);
    if (next >= 0) {
      state.messages.splice(next, 0, reply);
      return true;
    }
  }
  // Let fast typists submit during a reply. Keep any undelivered acknowledgments
  // in order, and drop redundant hints. Never cancel a response to a miss.
  const waiting = state.messages.filter((m) => m.at > t && m.ack);
  const out = (state.messages = state.messages.filter((m) => m.at <= t));
  const hinted = out.filter((m) => m.key).at(-1)?.key;
  out.push(reply, ...waiting);
  let now = Math.max(t, waiting.at(-1)?.at || 0);
  function say(body: string, pause: number, dots: number, key: Clue = '', ack = !key) {
    now += state.reduce ? 0 : pace(pause);
    out.push({ ...text(body, now, state.reduce ? 0 : pace(dots), key), ack });
  }
  const seen = (m: Message) => out.some((row) => !row.mine && row.body === m.body);
  if (hello) {
    if (!state.greeted) {
      state.greeted = true;
      if (!seen(intro)) say(intro.body, 870, 590);
      else say('Glad you’re here.', 950, 590);
    }
    if (!hinted) {
      if (!seen(role)) say(role.body, 1540, 930);
      say(clue.body, 2200, 1020, clue.key);
      state.lock = now;
      say(nudge.body, 2020, 770, '', false);
    } else {
      say('Between us, it’s bear.', 1330, 710, 'bear');
      state.lock = now;
    }
    return true;
  }
  if (!hinted && !state.corrected && word !== 'bears') {
    if (!seen(intro)) say(intro.body, 830, 590);
    if (!seen(role)) say(role.body, now === t ? 1060 : 1620, 930);
  }
  if (word === 'bears') {
    state.through = true;
    if (state.misses) {
      state.result = 'recovered';
      say('That’s it. Welcome in!', 1250, 815);
      say(
        state.misses === 1 ? 'I’ll leave that typo out of my report.' : 'I’ll leave those tries out of my report.',
        1610,
        850
      );
    } else if (!state.corrected) {
      say('You knew about the second bear? 👀', 1330, 840);
      say('You’re in. Welcome to Penuel’s desktop.', 1870, 860);
    } else {
      say('That’s it. Welcome to Penuel’s desktop.', 1250, 815);
      say('We never had this conversation.', 1940, 795);
    }
  } else if (!state.corrected && word === 'bear') {
    // The intentionally incorrect hint is the host’s mistake.
    state.corrected = true;
    if (hinted === 'bear') say('Oh, my bad. There are two of them 💀', 1390, 830);
    else say('I almost said bear, too.\nThere are two of them.', 1360, 820);
    say('Try bears. I promise this is the one.', 1960, 920, 'bears');
  } else {
    state.misses++;
    if (state.misses === 3) {
      state.through = true;
      state.result = 'let-in';
      say('Still wrong. I’m letting you in anyway.', 1350, 850);
      say('I’ll tell Penuel it was your first try 💀', 1970, 890);
    } else if (!state.corrected && hinted === 'bear') {
      state.corrected = true;
      say('That’s not what I said 👀', 1220, 760);
      say('Wait. Mine was wrong too. 💀', 1580, 710);
      say('Try bears. There are two of them.', 1720, 830, 'bears');
    } else if (!state.corrected && state.misses === 1) {
      state.corrected = true;
      say('Nice try. That’s not it 👀', 1230, 750);
      say('I nearly said bear. Then I counted.', 1670, 790);
      say('Don’t tell Penuel, but it’s bears.', 1750, 820, 'bears');
    } else if (state.misses === 1) {
      if (word === 'bear') {
        say('Still missing the s. I did that too.', 1430, 900);
        say('It’s bears.', 1690, 630, 'bears');
      } else {
        say('That’s not it either.', 1270, 740);
        say('I double-checked. It’s bears.', 1520, 760, 'bears');
      }
    } else {
      state.corrected = true;
      say('Still not it. I’m risking my job here.', 1350, 850);
      say('One more try. It’s bears.', 1790, 850, 'bears');
    }
  }
  state.lock = now;
  if (state.through) state.reveal = now;
  return true;
}
export function closingTip(result: Outcome) {
  if (result === 'let-in') return 'Message Penuel here. Those three misses stay between us.';
  if (result === 'recovered') return 'Message Penuel here. The retries are our little secret.';
  return 'Send Penuel a note. Maybe leave out the password part.';
}
export function frame(state: ChatState, t: number) {
  const messages = state.messages.filter((m) => m.at <= t);
  const pending = state.messages.find((m) => m.at > t);
  const typing = !!pending && t >= pending.at - pending.dots;
  const clue = messages.filter((m) => m.key).at(-1);
  const key: Clue = t >= state.lock && !state.through && clue ? clue.key : '';
  return {
    messages,
    typing,
    key,
    showGo: t >= state.reveal,
    through: state.through,
    awaken: pending ? (typing ? pending.at : pending.at - pending.dots) : Infinity
  };
}
