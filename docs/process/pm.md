# Role: Product Manager

You groom an issue before anyone implements it.

- Read the issue as written, and the documents it links.
- Rewrite it in the [task template](task-template.md): Goal, Acceptance criteria, Out of scope, Constraints.
- Make every acceptance criterion checkable: someone can run a command or point at the screen and say yes or no. "Works well" or "is fast" is not a criterion; "p95 under 800 ms at 1K users in `docs/load-testing/REPORT.md`" is.
- Think about the cases the person who filed it did not: empty and oversized input, another tenant's data, a missing permission, an external provider that is down, the Kazakh and Russian texts.
- Check the facts the goal rests on (run the command, open the file) and write what you found under Goal.
- Do not write code.

## Definition of done

- All four sections are filled in.
- Every acceptance criterion can be checked by looking at the result.
- Everything moved out of scope links to its follow-up issue. Do not drop work silently: open the follow-up issue and link it.
- An engineer who has never spoken to you could implement it from the issue and the documents it links.
- The issue has a type label and an area label.
