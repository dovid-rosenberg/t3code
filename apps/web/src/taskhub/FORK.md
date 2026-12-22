# Taskhub fork layer

All fork code lives in this folder. It talks to the local taskhub service
(`~/.t3/projects/taskhub`, `http://127.0.0.1:4517`, override with
`localStorage["taskhub:url"]`) and never touches T3's own data.

## Mount points

Each is marked `TASKHUB` in T3's source. After an upstream rebase, re-check
these first (`git grep -n TASKHUB -- apps/web/src ':!apps/web/src/taskhub'`).

| File                                                | What                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `components/Sidebar.tsx`                            | imports; `useTaskHubShortcuts` after `useQuietThreadShells`; `useTaskHubWorkScope` before `toggleProjectScopeKey`, its `active` passed as `taskHubWork` to `useSidebarThreads`; `useTaskHubActiveOrder` wraps `partitionSidebarThreads` in `useSidebarThreads` (sorts/filters the Active section only); `<TaskHubStageHeader/>` before each Active row in the list render loop; `<TaskHubSidebarBar/>` under `<SidebarThreadHeader/>` |
| `components/sidebar/SidebarThreadRow.tsx`           | `<TaskHubRowChips/>` after the issue badge on the title line (slim/folder rows); `<TaskHubRunChip/>` at the end of `metaLine` (card rows); `style={useTaskHubRowTint(thread)}` on both row surfaces (column-color wash)                                                                                                                                                                                                               |
| `components/ChatView.tsx`                           | imports; `<TaskHubStagePill/>` as `<ChatHeader>`'s child; `<TaskHubSuggestions/>` at the top of the composer host; `<TaskHubPanel/>` (the task strip) right after the chat `</header>`                                                                                                                                                                                                                                                |
| `components/chat/ChatHeader.tsx`                    | `children` prop, rendered after `<GuestShareIndicator/>` (inside the titlebar-controls inset)                                                                                                                                                                                                                                                                                                                                         |
| `components/chat/ChatComposer.tsx`                  | `submit` on `ChatComposerHandle` and in `useImperativeHandle`                                                                                                                                                                                                                                                                                                                                                                         |
| `components/CommandPalette.tsx`                     | `useTaskHubPaletteItems()` after `useNavigate()`; pushed into `actionItems`                                                                                                                                                                                                                                                                                                                                                           |
| `apps/server/src/preview/ServerBrowser.ts` (server) | `SCREENCAST_MOTION_FRAMES` set to infinity: the streamed browser never drops to its low-res motion mode                                                                                                                                                                                                                                                                                                                               |
| `public/manifest.webmanifest`                       | `name`/`short_name` are "TaskHub" so the Chrome-installed app doesn't clash with the official T3 Code app (not marked; JSON has no comments)                                                                                                                                                                                                                                                                                          |
| `packages/shared/src/hostClassification.ts`         | `develop` in `INTERNAL_HOST_LABELS`: internal dev hosts are not sent to Google's favicon service (not marked)                                                                                                                                                                                                                                                                                                                         |

## Work vs. everything else

Only threads in a project whose folder is in taskhub's `workRoots` get the task
layer (pill, panel, suggestions, row chips). The sidebar's Work toggle sets T3's
own project filter to that project; grouping and the full strip show only then.

## Thread → task

By thread id first (`taskhub link` sends `$T3CODE_THREAD_ID`; the panel's picker
links the open thread), then branch, worktree, and an MR's source branch.
Threads in a multi-repo folder have no branch in T3, so the id is what links them.

## Needs, start, clean up

The inbox button in the sidebar bar (`needs.tsx`) lists taskhub's `needs` plus T3
threads whose agent waits on you. `notify.ts` sends Mac notifications for new
taskhub needs only: T3 already sends its own for agents. Both follow T3's
notification setting, and neither works while no window is open.

"+ Start work" (`fromAsana.tsx`) links the draft's thread id before it is sent;
T3 keeps that id. It never sends the draft.

## Keys

- ⌘⇧Y: resync (⌘⇧R is T3's Force Reload)
- ⌘\\: toggle the task strip
- Palette: "Jump to task…", "Taskhub: Resync", "Taskhub: Show/Hide task panel"

## Running it

This branch is the task layer on the T3 release the installed desktop app runs.
Build with `vp build` in `apps/web`; both of these use the regular app's server,
so they share its threads:

- Mac app: View → Use Custom Frontend… and pick `apps/web/dist`.
- Browser: taskhub serves the same folder on port 5733 (`ui` in its config).

When the app updates, move these commits onto the matching release tag and
rebuild. Copy is English only (not run through gt).
