import { useState } from 'react';
import { Icon } from './parts';

/** One full-screen page: an engraving, a few lines over it, and a way on. */
export interface StoryCard {
  /** File name (without extension) of the engraving in public/art. */
  art: string;
  kicker?: string;
  title: string;
  lines: readonly string[];
  /** Short "what you do" points, each with an icon from public/icons. Used on the last page of the prologue. */
  points?: readonly { icon: string; text: string }[];
}

/** Shown once, before a new player's first run: why you are here, then what you do. */
export const PROLOGUE: readonly StoryCard[] = [
  {
    art: 'cathedral',
    kicker: 'Nine days ago',
    title: 'The bells stopped',
    lines: ['No priest has come out of the cathedral since. The doors are barred from the inside.'],
  },
  {
    art: 'caves',
    kicker: 'Beneath the nave',
    title: 'Something woke',
    lines: ['It was buried deep, a long time ago. Every night it climbs a little higher.'],
  },
  {
    art: 'catacombs',
    kicker: 'Tonight',
    title: 'You go down',
    lines: ['One torch. One life. As far as you can get.'],
    points: [
      { icon: 'sprint', text: 'Walk the dark' },
      { icon: 'sword-clash', text: 'Kill what walks' },
      { icon: 'stairs', text: 'Find the stairs' },
    ],
  },
];

/** Shown the first time each run reaches a new region. */
export const ARRIVALS: Record<string, StoryCard> = {
  catacombs: {
    art: 'catacombs',
    title: 'The Catacombs',
    lines: ['The cathedral laid its dead here in their thousands.', 'They have not stayed laid.'],
  },
  caves: {
    art: 'caves',
    title: 'The Caves',
    lines: ['Here the masons put down their tools.', 'Whatever kept digging did not use any.'],
  },
  hell: {
    art: 'hell',
    title: 'Hell',
    lines: ['There was never meant to be a floor below the last one.', 'It has been waiting for you by name.'],
  },
};

interface StoryProps {
  cards: readonly StoryCard[];
  /** The label on the button of the last page. */
  doneLabel: string;
  onDone: () => void;
  /** Offer a way past every page at once. For the prologue. */
  skippable?: boolean;
}

/** Full-screen pages, one at a time. A tap on the button moves on; the last one calls `onDone`. */
export function Story({ cards, doneLabel, onDone, skippable = false }: StoryProps) {
  const [index, setIndex] = useState(0);
  const card = cards[index] ?? cards[0];
  if (!card) return null;
  const last = index >= cards.length - 1;
  return (
    <div className="story" role="dialog" aria-modal="true" aria-label={card.title}>
      {/* Keyed so each page's picture and words fade in afresh. */}
      <div key={`art-${index}`} className="story-art" style={{ backgroundImage: `url("./art/${card.art}.jpg")` }} aria-hidden="true" />
      <div key={index} className="story-text">
        {card.kicker && <p className="story-kicker">{card.kicker}</p>}
        <h2 className="story-title">{card.title}</h2>
        {card.lines.map((line) => (
          <p key={line} className="story-line">
            {line}
          </p>
        ))}
        {card.points && (
          <ol className="story-points">
            {card.points.map((point) => (
              <li key={point.text}>
                <Icon name={point.icon} size="lg" />
                <span>{point.text}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className="story-foot">
        {cards.length > 1 && (
          <span className="story-dots" role="img" aria-label={`Page ${index + 1} of ${cards.length}`}>
            {cards.map((_, i) => (
              <i key={i} className={i === index ? 'dot dot-now' : 'dot'} />
            ))}
          </span>
        )}
        <button className="btn btn-primary btn-big" autoFocus onClick={() => (last ? onDone() : setIndex(index + 1))}>
          {last ? doneLabel : 'Continue'}
        </button>
        {skippable && !last && (
          <button className="btn btn-quiet btn-small story-skip" onClick={onDone}>
            Skip the story
          </button>
        )}
      </div>
    </div>
  );
}
