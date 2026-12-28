# Recorded derivations

What the pipeline in `scripts/derive/` is tested against, so that no test needs a
model (`docs/ARCHITECTURE.md` §4.8).

`answers/` holds answers that deriving models gave in the experiments behind the
pipeline, kept as the model wrote them except for one word: two Mirage answers
named the original game in a sentence of their reasoning, and say "arcade" there
instead, because `docs/DESIGN.md` section 2 keeps the original's names out of
everything but the arcade reference.

| File                   | Footage  | Who                                            | What it is for                                                  |
| ---------------------- | -------- | ---------------------------------------------- | --------------------------------------------------------------- |
| `ds-oracle.json`       | Deep Sea | the true stage, written as an answer           | the scorer's zero                                               |
| `ds-opus-t1.json`      | Deep Sea | Opus, given machine measurements               | the best recorded answer: 0.76 px entering                      |
| `ds-sonnet-t2.json`    | Deep Sea | Sonnet, given machine measurements             | a poor one: 12.29 px entering, 19.61 px diving                  |
| `ds-opus-eyes-r0.json` | Deep Sea | Opus, from the frames alone, first answer      | the gate's failure: a mirrored entry strays off the right edge  |
| `ds-opus-eyes2.json`   | Deep Sea | Opus, from the frames alone                    | every enemy one slot over: a crossing pair read as not crossing |
| `mi-opus-t1-r0.json`   | Mirage   | Opus, given machine measurements, first answer | the gate's failure: an entry strays off the bottom              |
| `mi-opus-t1.json`      | Mirage   | Opus, given machine measurements               | 0.67 px entering                                                |
| `mi-opus-eyes1.json`   | Mirage   | Opus, from the frames alone                    | a pair wrong lane by lane and right as a pair                   |

None of them carries `timeBase`, `measurements` or `priors`: they predate the
checks that ask for those. The loop test adds them where it needs them.

`round.stream.jsonl` is one real headless Claude Code session's `stream-json`
output, sanitised: the working directory reads `/KIT`, the session id is fixed,
the frame's image data and every field the parser does not read are gone. In it
the model read a file and a frame inside its working directory, ran one command,
and was refused one read outside it.

`validate-packs-failure.txt` is what `npm run validate-packs` printed for the
assembled `mi-opus-t1-r0.json`, with the tree's path replaced by `<tree>`.
