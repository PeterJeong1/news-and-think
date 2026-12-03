# How to make a News & Think lesson

This repository is a static site (GitHub Pages) where a teacher and a 13-year-old Korean student
(first year of middle school, reading above grade level) read a news story in English together and
then do a 5-question quiz and discuss three thinking questions. Your job is to add **one** new lesson, following every step below.

## 1. Find candidate stories

Run `python3 scripts/fetch_news.py list`. It prints recent BBC News and ABC News stories (last
5 days, no videos, none already used). Look at the titles in `data/lessons.json` and choose a
different topic from the recent lessons. Alternate between BBC and ABC when you can.

To read a story, run `python3 scripts/fetch_news.py read <url>`. If the script cannot reach a site,
use your web tools instead.

If you were given a specific story URL or topic, use that instead. A URL may come from any reliable
English-language news site, including Arirang News (arirang.com).

## 2. Choose one story

It should suit a 13-year-old: something that matters, that a young person can relate to, and that
opens up real discussion. Avoid graphic violence, sexual content, crime details, and stories that only
make sense with a lot of local political background. Prefer science, technology, environment, society,
culture, health, sport and human stories. A world event is fine if you can tell it without upsetting
detail. Read the full article. If you cannot read it, choose another one.

## 3. Write the lesson

- **Write a faithful summary of the real article.** The lesson must be based entirely on the article
  you read. Follow its order and main points, and keep its key vocabulary, tone and level so it
  still reads like real BBC or ABC news. Do not invent, guess or add anything that the article does
  not say. Keep names, numbers, dates and places exactly right.
- **Write the sentences yourself.** Do not copy the article sentence by sentence, and do not just
  reorder the words of its sentences. Summarize each section in your own sentences. You may quote what
  a person in the article said: keep each quote short (one sentence), put it in quotation marks,
  name the speaker, and use at most three quotes in a lesson.
- **Length and parts:** 450-650 words in 3 or 4 parts. Each part has a short heading and 1-3
  paragraphs. Follow the structure of the original article.
- **Level:** keep the article's own news English, about CEFR B1-B2. Do not simplify it into
  children's English. The glossary is there to help.
- **Glossary marking:** mark every word or phrase that a Korean third-year middle-school student
  probably would NOT know, meaning anything beyond Korean middle-school curriculum vocabulary
  (roughly CEFR A2). Include phrasal verbs, idioms and fixed expressions as single items. Wrap the
  **first** appearance in double square brackets, such as `[[drought]]` or `[[set off]]`. Do not mark
  proper nouns unless the student needs them explained. Expect about 20-40 items.
- **Glossary entries:** add one entry for each marked item. Its `word` must be exactly the text
  inside the brackets. The `definition` is plain, simple English that a 13-year-old understands, with no
  word harder than the one being explained, and it matches the meaning used in this article. The
  `example` is a new short sentence, not taken from the article. The `pos` is a short label such as
  noun, verb, adjective, adverb, phrasal verb or idiom.
- **Category:** pick the one key from `data/categories.json` that fits best: world, politics,
  economy, science, environment, health, sports or culture. If you were asked for a category, choose a
  story that fits it. Over time, try to cover all the categories.
- **Summary:** one or two simple sentences about what the story is about.
- **Title:** your own clear headline.
- **Quiz:** exactly 5 multiple-choice comprehension questions in simple English, as
  `{"question", "options": [4 strings], "answer": <0-3>, "explanation"}`. One option is clearly correct
  and the wrong ones are plausible. Spread the correct answers across positions. Use only facts from
  the article. Cover different things: the main idea, a detail, a number or fact, a word's meaning in
  context, and why something happened. The `explanation` is one short sentence based on the article.
- **Questions:** exactly 3 critical-thinking questions, in simple English a 13-year-old understands. They must go to the heart of
  this story and connect it to the student's own life, values and choices. Make them
  thought-provoking and a little philosophical, about things like fairness, responsibility, freedom,
  what makes a good life, what we owe each other or the future, and how we know what is true. Do not
  ask comprehension or fact-recall questions, yes/no questions, or generic ones such as "What do you
  think about this article?". Order them from close to the story to bigger and more personal. Each
  question has a short `follow_up` that pushes the thinking further, for example by asking for a
  reason, an example from the student's own life, or the other side.

## 4. Save it

Write the lesson as JSON to a new file, `data/lessons/new.json`, with exactly these fields:

```json
{
  "category": "science",
  "source_name": "BBC News",
  "source_url": "https://www.bbc.com/news/articles/...",
  "source_title": "Original headline",
  "title": "Your headline",
  "summary": "...",
  "parts": [ { "heading": "...", "paragraphs": ["...", "..."] } ],
  "glossary": [ { "word": "drought", "pos": "noun", "definition": "...", "example": "..." } ],
  "quiz": [ { "question": "...", "options": ["...", "...", "...", "..."], "answer": 2, "explanation": "..." } ],
  "questions": [ { "question": "...", "follow_up": "..." } ]
}
```

Then run:

```
python3 scripts/add_lesson.py data/lessons/new.json
```

The script checks the lesson. It renames the file to `<date>-<slug>.json` and adds the lesson to the
top of `data/lessons.json`. If it reports problems, fix the lesson and run it again until it passes.

## 5. Publish

If `data/lessons.json` still lists the sample lesson `sample-teen-sleep`, remove that entry and delete
`data/lessons/sample-teen-sleep.json`.

Commit only the files under `data/`, with the message `New lesson: <title>`, and push to `main`.
GitHub Pages publishes the site from `main`. Finally, report the lesson's title, its source and the
three questions.
