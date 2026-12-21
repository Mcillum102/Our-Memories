/* 问答里所有固定的文字都在这里，直接改引号里的内容就行。
   {大括号} 里的是会自动换成实际数字或内容的占位符，请原样保留（可以不用，也可以调换位置）。
   题目本身、选项、答案、揭晓文字不在这里，在网站里点「管理题目 → 编辑」改。
   不想改的行可以删掉，会自动用默认文字。 */
window.TEXTS = {

  /* 问答页面 */
  quiz_title: "趣味问答",
  quiz_subtitle: "点开一张封面，开始那一组问答。",
  set_intro: "{n} 题 · 满分 {max}。四选一有 1 分钟倒计时，答得越快分越高；猜数字拖滑块，越接近越高；填空写对拿满分；有提示的题可以点开看，但得分减半；连对还有加成。",
  start: "开始答题",
  shuffle: "打乱顺序",

  /* 答题时 */
  countdown: "3|2|1|GO",
  progress: "第 {n} / {total} 题 · {type}",
  type_mc: "四选一",
  type_num: "猜数字",
  type_text: "填空",
  score: "得分 {score}",
  streak: "连对 ×{streak}",
  hint: "提示：{hint}",
  hint_btn: "💡 看提示（得分减半）",
  hint_note: "（用了提示，得分减半）",
  submit: "就这个了",
  text_placeholder: "写下你的答案",
  text_empty: "先写点什么",

  /* 答完一题后的反馈 */
  right: "答对了！",
  wrong: "答错了",
  timeup: "时间到",
  text_wrong: "不对哦",
  num_exact: "猜中了！",
  num_close: "很接近！差 {diff}",
  num_far: "差 {diff}",
  mc_line: "正确答案：{answer}",
  num_line: "答案是 {answer}，你选的是 {guess}。",
  text_line: "正确答案：{answer}　你写的是：{guess}",
  bonus: "（含连对加成 {bonus}）",
  next: "下一题",
  see_result: "看结果",

  /* 全部答完后 */
  done: "答完了",
  max_line: "满分 {max}（不含连对加成）",
  again: "再来一次",
  back: "回到题目列表",
};
