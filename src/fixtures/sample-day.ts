export const sampleDay = "2026-11-29";

const notes = [
  "ugh forgot to reply to Priya about the revised numbers. I’ll send them when I open my laptop tomorrow",
  "milk’s gone again lol. I can grab some on the way home tomorrow",
  "knee was weird after cricket. gonna skip tomorrow’s run and take a walk instead",
  "that article on database indexes finally clicked. gonna try the example tomorrow over lunch",
  "feel awful for snapping at Arun in standup. I’ll ping him tomorrow morning and own it",
  "three meetings about the same slide. genuinely what did we even do today",
  "maybe I should become one of those people who goes to bed at 10 lol. wrecked today",
  "wait so reverse swing is about the condition of both sides of the ball? that explains yesterday",
  "hit a straight drive clean for once and even the bowler grinned",
  "mum sent a voice note laughing halfway through her own joke. played it twice",
];

export const sampleThoughts = notes.map((text, index) => ({
  id: "sample-" + String(index + 1).padStart(2, "0"),
  text,
  capturedAt: new Date(Date.parse(sampleDay + "T03:30:00Z") + index * 60 * 60 * 1000).toISOString(),
}));
