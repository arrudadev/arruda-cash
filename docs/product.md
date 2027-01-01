# Product

What the app does, the words it uses and what was decided about its behavior. [architecture.md](architecture.md) says how
it is built.

Read this before changing or reviewing behavior. What is written here is on purpose, even when it looks odd. When a
decision changes, change it here in the same pull request. When something is not here and is not clear, ask.

## What it is

Arruda Cash is an app to manage personal expenses. It connects to the person's banks and cards through Pluggy, imports what
was spent, and shows the total of each month and what it went to.

The person organizes the expenses in categories, by hand or with rules that do it on import, and leaves out what was not
really an expense, such as a transfer between their own accounts. They can also note fixed bills and subscriptions, which
appear with the card installments, to see how much of a month is already taken. Of what was spent, they see how much is
fixed and how much varies. They can also connect Claude and ask it about their expenses, for the analyses that no screen
has.

- It is about expenses, so income gets no attention.
- It is for personal use today, with few users. Data is still isolated by user as if there were many.
- Volumes are those of one person: a few hundred transactions a month and up to 20 active banks. A cost that only matters
  far above that is not a problem to solve.

## Words

| In the code          | On the screen     | Meaning                                                                             |
| -------------------- | ----------------- | ----------------------------------------------------------------------------------- |
| `bank`               | Banco             | A connection authorized in Meu Pluggy, added by its ID                              |
| `bank_account`       | Conta             | A checking account, a savings account or a card, which may be on or off             |
| `bank_transaction`   | Lançamento        | What the bank sent. A negative `amountCents` is an expense, a positive one a refund |
| refund               | Estorno           | Money back on a card. It lowers what was spent                                      |
| correction           | Correção          | The category of a transaction, or the reason it does not count                      |
| ignored              | Ignorado          | A transaction left out of the totals by its correction ("Não contar")               |
| review               | A revisar         | What the bank stopped sending, and what has no category in a month                  |
| missing              | Sumiu do banco    | A saved transaction that the bank stopped sending, which "waits for review" here    |
| `transaction_rule`   | Regra             | Words that give a category, or a reason not to count, to what is imported           |
| own description      | Descrição própria | The name the user gave to a transaction                                             |
| first month          | Mês inicial       | The month from which the user wants to have transactions                            |
| own month            | Conta em          | The month the user chose for a transaction to count in                              |
| `commitment`         | Compromisso       | A fixed bill or a subscription typed by the user, with an estimated amount          |
| installment          | Parcela           | One part of a card purchase, which the bank sends as a transaction of its own       |
| `commitment` flag    | É compromisso     | The mark of a category whose transactions are all taken for commitments             |
| `commitments` type   | Fixos             | What counts and is an installment or in a marked category                           |
| everyday spending    | Variáveis         | The rest of what counts. With the fixed, it is everything                           |
| synchronization, run | Sincronização     | Reading the banks and importing what is new                                         |

## Screens

| Address         | Screen              | State                                                       |
| --------------- | ------------------- | ----------------------------------------------------------- |
| `/`             | Visão geral         | What was spent, fixed and variable, and what is committed   |
| `/transactions` | Lançamentos         | List by month, totals, search, filters, corrections, review |
| `/commitments`  | Compromissos        | What is already taken in a month                            |
| `/categories`   | Categorias e regras | Two tabs, one for each                                      |
| `/accounts`     | Bancos e cartões    | Banks, the accounts of each one and which are on            |
| `/consent`      | Autorizar           | Claude asks for access, which is accepted or refused        |

Items are edited in a side panel, or a drawer on mobile, never inside the list.

On mobile there is no sidebar, so every screen with the bottom bar has the icon and the name of the app at the top. They
scroll away with the page, because the height of a phone is precious.

## Decisions

### The open month

- Visão geral, Lançamentos and Compromissos have an arrow on each side of the month picker, to the previous and the
  next month, so that going through them takes one click each. The month of a panel or a form has none.
- The previous arrow stops at the [first month](#the-first-month), also in Compromissos. The picker does not, so that a
  transaction moved on purpose to an earlier month can still be reached. Without a first month, or while it is not known,
  the arrow does not stop.
- The month follows the person from one screen to another through the menu, also after passing by a screen without one,
  such as Categorias e regras. Only the month is kept, not the filters, the search, the tab or the page.
- It is kept in memory only, so that opening the app again starts in the current month.

### Lists

- Every screen that searches or filters a list has it in the same place: the tabs, and right below them the search field,
  followed by the filters. A new screen follows the same order, so that nothing has to be looked for.
- On mobile the search field is always visible, with one button beside it: the filters, or the sort where there is no
  filter. The filters and the sort of a list of transactions are in the drawer of that button, and the search is not.
- The number on that button counts the filters, not the search, and clearing the filters keeps what was searched.

### Banks and accounts

- The person authorizes a bank in Meu Pluggy and types its connection ID in the app, because that ID may change.
- A new account starts off. Nothing is imported before the first choice of accounts is confirmed with "Sincronizar".
- Pressing "Sincronizar" confirms every account listed at that moment, including the ones still marked as new, even if
  Pluggy fails after it. They stay off, and only what that synchronization finds is new afterwards.
- Turning an account off keeps what was imported from it.
- An account that Pluggy stops sending stays listed as not found, and goes on by itself if it comes back.
- Synchronizing only happens when the person presses the button. If it fails, pressing again is the way to retry.

### What is imported

- From checking and savings accounts, only money that goes out. Salary, incoming Pix and money returned to the account are
  never saved, so they cannot change a total. For a purchase returned that way, the person marks the expense as "Não
  contar", with the reason "Devolvido".
- From cards, purchases and refunds. The payment of the bill is left out on the side of the card, where any credit with
  "pagamento" in its description is taken for one, unless the bank marks it as a refund.
- The payment of a card bill **is** imported from the bank account, as an expense, because Pluggy does not identify it
  there. It counts until the person, or a rule, gives it the reason "Pagamento de fatura".
- Moves to the bank's own reserve are left out. A transfer to another account of the same person is imported, and has the
  reason "Entre minhas contas".
- Pending transactions count.
- Each installment is in its own month, the first in the month of the purchase, even when the bank sends another date.

### The first month

- The person may choose the month to import from, in "Bancos e cartões", because the first months that a bank sends may be
  incomplete, and a month that is not whole only gets in the way. It is one for all the accounts. Without it, everything
  that the banks send is imported.
- Choosing it deletes what is before, which is the one time that several transactions are deleted at once. The panel says
  how many they are, and asks before doing it. It cannot be undone.
- No synchronization brings that back, not even of a new account or of a bank that was connected again.
- It goes by the date of each transaction, so an installment from that month on is there although its purchase was before.
- What the person moved across it stays. Moved from before it, the transaction is wanted in the month it was taken to.
  Moved to before it, the bank may still send it, and it would come back in the month of its date.
- A month to come cannot be chosen, as it would delete everything until today.
- Choosing an earlier month later does not bring back what was deleted, as a synchronization only reads the last months
  again. That is accepted. There is no way back to having no first month, and an old one does the same.
- Commitments, categories and rules do not follow it.
- The overview compares nothing with a month before it, neither the totals nor the categories, as such a month is not
  whole. Neither view of its month by month goes back before it, but for the open month, which is always shown.

### Review

- "A revisar" has what the bank stopped sending, of every month, and what counts in the open month and has no category.
  So it has the month picker, and says that what vanished is of every month.
- What vanished does not count, so it is never also among what has no category, and nothing is listed or counted twice. A
  filter of the tab, "Motivo", separates the two.
- Whenever this document says that something waits for review, or is in review, it vanished from the bank. What only has
  no category counts and can be corrected as anywhere else.
- Nothing is deleted by itself. The person removes what vanished or keeps it, and until then it does not count and cannot
  be corrected. One that is kept and has no category stays in the tab, if it is of the open month.
- One without a category opens the panel of the transaction, and leaves the tab once it has one.
- The notice above the list of the month is only of what vanished, which changes a total without the person having done
  anything. What has no category is marked in the list itself.

### Categories and corrections

- A user starts with no categories.
- A category has one of 18 colors, and two may have the same one. They cannot all look very different, which is accepted
  because the name is always beside the color.
- A new category starts with the color that the fewest categories have, and with the first of the picker on a tie,
  wherever it is created from. The person may choose any other. No category changes its color by itself.
- A transaction has a category or a reason not to count, never both.
- Expenses with no category count.
- What the person decided by hand is never changed by a synchronization, nor by applying a rule. Choosing "Sem categoria"
  is a decision too. The exception is a rule made from that same transaction.
- Saving a panel in which nothing changed saves nothing. If a rule was applied in another tab meanwhile, its result stays.
- Deleting a category in use asks where its transactions and rules go. With "Sem categoria", its rules are deleted.
- The own description only changes what is shown and searched. Rules and synchronizations use the one from the bank.

### Fixed and variable spending

The person already knows their fixed bills, subscriptions and installments. What they want to watch is the rest, which is
what they can still change during the month. On the screen, the first are "Fixos" and the rest "Variáveis", and the two
always add up to everything.

- A category may be marked as a commitment, with "É compromisso" in its panel, off by default. Everything in it is fixed,
  in every month, at once. No rule or transaction is marked, and nothing is linked to the
  [commitments](#commitments) typed by hand.
- Every installment is a commitment, the first one too, whatever its category.
- The variable spending is what counts in the totals and is neither. What has no category is variable.
- A refund follows its own category and installment. So the refund of a purchase in installments, which the bank sends
  without a number, lowers the variable spending and not the fixed one. That is accepted.

### The name of an installment

- A new name for an installment is for every installment of the same purchase, the future ones too, from whichever screen
  it is given, and going back to the bank description goes back in all of them. A purchase is one thing to the person,
  who would otherwise name it again every month. The panel says so before saving.
- The bank does not say which purchase an installment is of. The same purchase is the same account, bank description,
  number of installments and first month, which is the one of the date less the installments before it. A number at the
  end of the description, such as "3/10", does not count, and the amount may differ by some cents.
- Two with the same number are two equal purchases, and guessing would rename the wrong one: only the one that was opened
  takes the name, and the panel says so.
- An installment imported later takes the name that the others of its purchase have. It takes none when they have more
  than one or there is an equal purchase, and a name already given is never replaced.

### The month in which a transaction counts

- The person may move a transaction to any month, before or after, in its panel, under "Conta em". A bill is often paid
  a few days before its month starts or after it ends, so two payments of it fall in one month and none in the other, and
  the months cannot be compared.
- It is only done by hand. Nothing moves by itself, neither by a rule nor from a day of the month on.
- Choosing the month of its date again takes the choice back.
- It is listed only in the month in which it counts, so that the list adds up to the total, and everything of a month
  follows it: the list, the counts, the total of the month, the overview and the commitments. A date of another month may
  then show in the list.
- The date that the bank sent does not change, and is the one shown and sorted by. The list marks it, as in "Conta em
  janeiro", with the year when the two months are half a year apart or more.
- Installments may be moved too, one at a time, so a month may have two of the same purchase. The last month told for a
  purchase stays the one of its installments as the bank dates them.
- A synchronization does not undo it, also when Pluggy gives the transaction a new ID or another date.
- What waits for review cannot be moved.

### Rules

- A rule acts on what is imported for the first time. It never changes what is already there, unless the person asks for it
  when saving the rule.
- Editing or deleting a rule does not undo what it did.
- It matches whole words in sequence. The longest text wins.
- The count shown before applying is of everything the rule reaches, including what already has that result.
- The panel of a transaction lists the rules whose words are in its bank description, in the order in which they win,
  also after a correction by hand. Below them, folded as a category may have dozens, are the other rules that give the
  category chosen there, or the reason when it does not count. It is how to reach a rule without looking for it among
  all of them.
- A rule opens there over the transaction and does what it does in its own page, including being deleted. Changing it
  there changes the transaction only if it is applied, as anywhere else.
- When an applied rule changes the transaction that is open, what was not changed in its panel shows the new value, and
  what was changed stays.

### Totals

- What was spent is expenses less refunds, only from bank transactions. It may be negative, shown with a `+`.
- The total of the month does not follow search, filters, tab or page.
- What is ignored or in review does not count.
- With a search or a filter, the list of transactions says how many were found and their sum, of the whole result and
  not only of the page, as the commitments do. The sum follows the rules above, so it says how many listed ones are left
  out of it, or the screen would look wrong. In "Ignorados", where nothing counts, there is no sum, only how many.

### Overview

- From the top, the page has two totals, the accounts and cards, the categories and the month by month.
- A filter, "Tudo", "Fixos" or "Variáveis", splits it by the [fixed and variable spending](#fixed-and-variable-spending).
  It is beside the month, because it changes almost the whole page, which was not clear while it was further down. It
  opens in "Tudo", and the choice stays when the month changes.
- The first total is what was spent, of what the filter shows. In "Tudo" it also says how much of it is fixed and how
  much variable, and filtered how much was spent in the month. "Comprometido" is beside it, and is still the estimate
  described in [Commitments](#commitments), which neither the filter nor the mark of a category changes. The two are never
  added.
- The filter also changes the accounts and cards, the categories and the month by month, with the month before and the
  percentages worked out over what is shown. Their titles say what is filtered. The notice does not follow it.
- The links to the transactions take the choice along, so that the list matches the number clicked. The one of the
  notice, which is of everything, opens the list of everything.
- A month with something that counts but nothing of the chosen side says so in place of the accounts and the categories.
- The comparison is always with the whole month before. In the current month it only says how that one ended, because a
  month that is not over would always look lower. A month to come, or one after a month with nothing that counts, has no
  comparison.
- The accounts and cards are one list, from the one with most spent, each with its share of the sum and a bar in relation
  to the biggest, as the categories, and above them, as where the money leaves from matters as much. A control, "Tudo",
  "Contas" or "Cartões", says which are listed, and the sum under the title and the percentages are of those.
- Every account that is on is listed, also with R$ 0,00, so that the start of a month does not hide any. One that is off
  is there only with something in the month, because it counts in the total, but opens nothing, as the filter of the list
  does not take it.
- The categories go from the one with most spent in the month, and "Sem categoria" is one of them. One with something
  only in the month before shows R$ 0,00.
- A category or an account with more refunded than spent shows with a `+`, without bar or percentage. The percentages are
  of what has something spent.
- The categories open with the 8 biggest. A button in the corner shows them all, and then folds back to those 8.
- "Mês a mês" has two views, chosen in its corner: "Gastos" and "Compromissos". The choice, as the one of the accounts,
  stays when the month changes.
- "Gastos" shows the twelve months that end in the current one, so that the bars do not move when one is clicked. When
  the open month is not among them, they end in it. The empty months before the first one with something are not shown,
  but for the open one, and one with more refunded than spent has no bar and shows with a `+`. A bar opens its month on
  this same page. On mobile only the open month has its value written. Which months are empty does not depend on the
  filter, so that it does not move the bars.
- "Compromissos" looks ahead, to see month by month when what is committed goes down, and does not follow the filter. It
  shows twelve months from the one before the current one. When the open month is not among them, they start in the month
  before it. Each bar has the installments over the fixed bills and subscriptions together, and its amount is the total
  of that month in [Commitments](#commitments).
- A line above the bars tells the open month, its amount and the difference to the month before. In "Gastos" it compares
  as the first total does in the current month and in one to come. In "Compromissos" any month is compared, as the
  estimates are known ahead.
- "Mês a mês" stays whenever the person has imported something, also in a month with nothing, or a bar leading to such a
  month would take the chart away.
- A row of the categories or of the accounts opens a panel over the overview, with the total of the row and the
  transactions that it sums, from the newest. The page does not change, because leaving it at each click gets in the way
  of understanding where the money went. A link in the panel leads to the same list in Lançamentos.
- A transaction of that panel opens over it, where it can be corrected. One that leaves the category or the account
  leaves the panel too, which stays open even when nothing is left.
- What waits for review is not in that panel, because it is not in the total. The panel loads 100 transactions at a
  time and says when there are more, and only with the whole list loaded says how many it left out, as that number is
  not known before.
- There is no list of the biggest expenses of the month, which was taken out because it was not useful.
- "Sem categoria", among the categories, counts what is in the totals of the month. The list of Lançamentos that it
  leads to may also show one that waits for review, and that difference is accepted.
- The notice says how many are to review, those without category in the month and those that vanished, of any, and opens
  "A revisar" in the open month, so its number is the one of the tab.
- Who never imported sees the invitation to choose accounts, or that the synchronization is running, and no filter nor
  month. A month with nothing keeps the two totals, and says so instead of the accounts and the categories. It has no
  notice of what is pending, even when something waits for review.
- The synchronization button, the time of the last one and the banks with problems are as in Lançamentos.
- It has no other filters, no forecast of how the month will end, and does not compare what was committed with what was
  spent.

### Lists of transactions

- What is ignored is listed only in the "Ignorados" tab, because by default the person does not want to see it. The
  first tab has the other transactions of the month and is called "Gastos", as "Todos" would not be true of it. The tab
  of what is to review still has everything that vanished, ignored or not, or one of them could not be answered.
- The list has a filter by type: "Tudo", "Variáveis", "Fixos", "Só parcelas" and "Sem parcelas". "Variáveis" and
  "Fixos" split the list by the [variable spending](#fixed-and-variable-spending), and the other two by the installments
  alone. It joins the other filters, and the total of the month does not follow it. What waits for review is listed by it
  too, although it does not count, as with "Sem categoria".
- Search only looks inside the open month, and in "A revisar" also in what vanished from any.
- The list is one, with the date of each transaction in a column, or in the second line on mobile. It is not divided
  by day, which looked cluttered, so there is no total of each day. It goes from the newest to the oldest, and the date
  sorts it like the other columns.
- A category filter or sort has no effect in "Ignorados", where nothing has a category, and neither has the filter by
  type. They stay in the address and come back in the other tabs.
- Between 768 and 1023 px the date and the account are under the description, and there is no control to sort by them.

### Commitments

- They are planning: how much of a month is already taken. That is every commitment and every card installment of the month,
  whatever the tab, and it is never added to what was spent.
- "Todos" is one list, with the type of each in a column, or in the second line on mobile. It is not divided by type,
  which looked cluttered. It goes by due day and then name, what has no day last, and the columns sort it. Between 768
  and 1023 px the day and the end are under the name, and there is no control to sort by them.
- The search is by name, inside the open tab and month, and says how many were found and their sum, so that the ones
  named with the same beginning can be summed. The total of the month never follows the search nor the tab.
- The amounts typed by the person are estimates. Nothing says whether one was paid or is late, and none is linked to a
  transaction, a category or a rule.
- Editing one changes the past months too. Ending one is filling its last month. Deleting takes it out of every month.
- The installments come from the bank, which already sends the future ones, so nothing is projected. They are
  transactions, and count in what was spent in the same month. One opens the panel of the transaction, with everything it
  does in Lançamentos: the name, the month in which it counts, the category and not counting. Renaming one should not
  take finding it in another screen. Its amount and its end are the bank's, so they cannot be edited or ended.
- An installment that is ignored or in review is not there.
- A refund does not take out the installments of its purchase, because matching the two would be a guess. To take them
  out, the person marks each one as "Não contar", and the refund too: alone, it would lower the total of a purchase that no
  longer counts.
- "Nenhum compromisso ainda" only shows when the person typed none and the month has no installment.
- What is added from the "Parcelas" tab is a commitment, so the page goes to the tab of its kind.

### Asking Claude

The person adds the address of the app plus `/mcp` as a connector in Claude, signs in with their account of the app and
authorizes it. Claude can then read their data to answer questions, such as the average spending on a category, and show
it in a view with the look of the app, inside the conversation.

- What is asked, and what Claude reads to answer it, goes into the conversation with Claude, outside the app. The page
  that authorizes says so.
- It is read-only. Nothing asked there changes a category, a rule or a transaction.
- Only Claude can connect. Any other application is refused.
- [Fixed and variable spending](#fixed-and-variable-spending) are the same as on the screens.
- Averages are by month, over closed months only: the current one is left out unless it is asked for. A month of the
  period with nothing counts as zero.
- Nothing is before the [first month](#the-first-month), nor before the first one with something. Asking for 12 months
  when there are 7 gives the average of the 7, and says so.
- Amounts of commitments are estimates, and are never added to what was spent.
- Spending and lists have only what counts in the totals: what is ignored or vanished is not there.
- It stays connected until the person removes the connector in Claude. Signing out of the app does not disconnect it,
  and a connection that is not used for 30 days asks to sign in again.

#### The view

- Claude chooses what it shows, among totals, spending month by month, commitments month by month, spending by category
  or by account, and a list of transactions, with up to 6 of them. Each may be of its own period and filters, and the
  totals and the spending by category or account may be compared with another period.
- Every number comes from the app. Claude says what to show and never how much it is, so a view cannot be wrong about an
  amount. The only words it writes there are the titles.
- It has the look of the app, dark even inside a light conversation, and says the period and the filters of each part.
- It is only read: nothing there opens the app or changes anything. Claude stays free to draw something else when none of
  the parts fits.
- The bars by month are at most 12, the categories or accounts 20, with the rest together, and the transactions 20.
- Two periods of different lengths are compared by their monthly averages in the totals. In the spending by category or
  account both columns are totals.

## Known gaps

Accepted for now. They are not decisions, and may be fixed when they start to matter.

- A synchronization whose Pluggy pages go in a loop of two or more never ends. One page that points at itself is refused.
- A page number or an account ID typed wrong in the address of the transactions may show an error instead of being ignored.
- A tab does not notice a synchronization started in another tab or device until the app is opened again.
- A category created in another tab or device may show as "Outra categoria" in the overview until the categories are
  loaded again, and its link may then list the whole month. No amount is wrong.
- The app has no screen to see or cut what is connected. Removing the connector in Claude makes Claude forget its
  tokens, and the app keeps them until they expire. To cut them in the app, they are deleted from the database, and an
  access token already given still works for up to an hour.

## Not in the app

Not built on purpose: income, invoices, balances, cash expenses typed by hand, budgets, investments, a light theme, sign-up,
due date warnings and searching every month at once.
