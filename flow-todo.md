# Flow diagrams: list page and editor page

Tasks to create, edit and delete flow diagrams of `ejfdelgado-common-ts` in this project, with pages built like the ones of [books](src/app/pages/books).

**Status:** developed. What is left is to test it with a real session and the local backend (9.2), and to publish (1.3 and 9.3).

| Page | Address | New component | Based on |
|---|---|---|---|
| List of flows | `#/flows/all` | `pages/flows/flow-collection` | [book-collection](src/app/pages/books/book-collection/book-collection.ts), with the paging by author of [document-collection](src/app/pages/documents/document-collection/document-collection.ts) |
| Flow editor | `#/flows/this?col=flow&id=…` | `pages/flows/flow-single` | Layout of [book-single](src/app/pages/books/book-single/book-single.ts), menu and save of [document-single](src/app/pages/documents/document-single/document-single.ts) |

The diagram itself is a third component, `components/flow-editor`, used by the editor page.

## Decisions

- [x] **Each person sees only their own flows**, as in `docs`. Only the author can open, change or delete a flow, so there are no share buttons and no read-only mode.
- [x] **The request limit of `common-backend` goes up to 1 MB.** The code is changed and the deploy is in progress (1.3). With the previous limit of 100 KB, a flow could have about 58 nodes with 3 functions each.
- [x] **Tests use the local backend**, at `http://localhost:8080`.
- [x] **The cards have no image**, as in `docs`, only title and description.
- [x] **The session is renewed in the interceptor (1.4)**, so it works in the whole app and not only in the pages of flows.

## How it is built

- **One Firestore document per flow**, in the collection `flow` (`pro-flow` in Firestore). It has the data of the card (title and description) and a text field, `flow`, with the design.
- **The design is `{ id, nodes, arrows, model }`**, where `model` is the initial data of the flow. These are only some of the keys of `canvas.getJson()`; the others are the state of a run and must not be saved. With them, a flow whose start node was deleted can't be opened again, and one whose start was moved to another node still starts at the old one.
- **The design is saved as JSON text, not as an object.** The backend merges objects when it saves, so a variable deleted from the initial data would come back. Firestore also allows 20 levels of nesting at most, and 4 functions nested in each other exceed them.
- **No new dependencies.** Nodes are HTML and arrows are one SVG. `FlowBox`, from the library, already calculates anchors, sizes and resizing.
- **It is saved with a button**, without live updates, because a live update would replace what is being edited.
- **Texts are in Spanish**, written in the templates as in books. As with books, no other page links to the list.

**Careful when testing:** the local backend also uses the production database (`ENV="pro"`), so the test flows are saved there.

## Tasks

They are in order of development. The deploy of 1.3 is only needed before publishing the pages.

### 1. Firestore, backend and session

- [x] **1.1 Read rule**
  - [x] Add the rule of `pro-flow` to [firestoreRules.txt](config/firestoreRules.txt), the same as the one of `pro-document`:
    ```
    match /pro-flow/{document=**} {
      allow read: if
      request.auth != null &&
      resource.data.author == request.auth.uid;
    }
    ```
  - [x] Publish the rules in the Firebase console. Nothing in this repository deploys them.
- [x] **1.2 Indexes of `pro-flow`**
  - [x] `[] search, updated (desc), __name__ (desc)`
  - [x] `author (asc), updated (desc), __name__ (desc)`
  - [x] `[] search, author (asc), updated (desc), __name__ (desc)`
- [ ] **1.3 Request limit, in `common-backend`**
  - [x] Set `express.json({ limit: '1mb' })` in [app.ts](../common-backend/src/app.ts#L62). A Firestore document can't be bigger than that either.
  - [x] Raise the version, to 1.17.1.
  - [x] Set it in `common_backend_image`, in [env.pro.tfvars](../common-infra/env.pro.tfvars).
  - [ ] Publish the image and apply terraform. Mark it if it is already done.
- [ ] **1.4 Keep the session valid while editing**

  It is also in [bugs.md](bugs.md), because it affects the whole app. The token sent to the backend was requested only when signing in, and it expires after one hour. From then on the backend took the user as anonymous.
  - [x] In [auth.interceptor.ts](src/app/interceptors/auth.interceptor.ts), when there is a session, send the result of `user.getIdToken()` instead of the stored token. It returns the current token and renews it only when it has expired.
  - [x] If the token can't be renewed, make the request fail instead of sending it as anonymous.
  - [ ] Check signing in, signing out and another page that saves, with a real session, because this changes the requests of the whole app. So far it was only tested with a simulated session.
  - [x] Mark it as fixed in [bugs.md](bugs.md).

### 2. Types and pure functions

New file `src/app/tools/FlowTools.ts`. It must import Angular services only with `import type`, so that it can run in Node (2.5).

- [x] **2.1 Document and design**
  - [x] Type `FlowDataType`: `BasicDataType` plus `flow?`.
  - [x] Function that takes the design from a canvas, with only its four keys.
  - [x] Function that loads the text of a document in a canvas. Without text, the canvas is empty. With text that isn't valid, it throws an error that the page can show.
- [x] **2.2 Drawing**
  - [x] Path of an arrow: a curve that leaves one anchor and enters the other following their `normal`.
  - [x] Arrow from a node to itself: it goes around the box.
  - [x] Several arrows between the same two anchors: separated, so each one can be seen and clicked. The library allows them.
  - [x] Position of the text of an arrow.
  - [x] Rectangle that contains all the nodes, to center the diagram.
- [x] **2.3 Texts**
  - [x] Function of a node, such as `counter = increment(counter)`, using `dynamicVariableToText`.
  - [x] Condition of an arrow, such as `counter < 3`, using `compositeConditionToText`. It is empty when the arrow has no conditions.
  - [x] Problems found by `validate()`, in Spanish, from their `code` and with the name of the node. The messages of the library are in English and identify the nodes by id.
- [x] **2.4 Known variables**
  - [x] Function that returns the JSON for the variable pickers, which only offer paths that already exist in it. It has the initial data, the variables where the functions save their outputs, and `lastError` (`nodeId`, `errorMessage`, `timestamp`), which the engine fills in when a node fails.
  - [x] Build it on a copy, without changing `canvas.model`.
- [x] **2.5 Test script**
  - [x] Create `src/app/tools/FlowTools.test.ts`, a plain script like [solvePnP.test.ts](src/app/tools/solvePnP.test.ts), because the project has no tests configured. To run it:
    ```
    npx esbuild src/app/tools/FlowTools.test.ts --bundle --platform=node --format=esm --tsconfig=tsconfig.json --outfile=/tmp/flow-tools.mjs && node /tmp/flow-tools.mjs
    ```
  - [x] Cases: empty flow, save and load again, delete the start node, move the start to another node, arrow to the same node, two arrows between the same anchors.

### 3. List page

- [x] **3.1 Components and routes**
  - [x] Create both pages. They were written by hand, but these commands make the same files:
    ```
    npx ng generate component --standalone --skip-tests pages/flows/flow-collection
    npx ng generate component --standalone --skip-tests pages/flows/flow-single
    ```
  - [x] Add `flows/all` and `flows/this` to [app.routes.ts](src/app/app.routes.ts#L50-L58) with `loadComponent`, next to the ones of books.
- [x] **3.2 Copy the list of books**
  - [x] Copy the template, the styles and the class, with `MODEL_NAME = 'flow'` and the title "Flujos".
  - [x] Keep the search, "Ver más" and opening a card.
  - [x] Remove the share buttons, with `shareLink: false` and `shareQR: false` in `cardConfig`, and also `localShare()` and `shareSrv`.
  - [x] Show the cards without image, with `hasImage: false` in `cardConfig`.
  - [x] Remove what the class doesn't use: `liveSubscription`, `http`, `fileSrv` and `locationSrv`.
- [x] **3.3 Load the list**
  - [x] Page as in books, 20 at a time and the last updated first, with `author: this.user?.uid`.
  - [x] Without a session, don't search: show a text and a button to sign in. The rule refuses a search without author.
  - [x] When it fails, show a message and log the error. Books hides it, so a missing index or a wrong rule looks like an empty list.
  - [x] Show different texts when there are no flows yet and when the search finds nothing.
- [x] **3.4 Create**
  - [x] Menu option "Agregar flujo". It calls `loginAndWait()` before opening the form, because the backend accepts documents without a session. A flow like that has no author, so nobody could open it and anybody could delete it.
  - [x] Form with Título (required) and Descripción, like the one of books but without Imagen. Define it in `pages/flows/flow-form.ts`, because the editor page uses it too (4.7).
  - [x] After creating a flow, open it in the editor.
- [x] **3.5 Edit the data and delete**
  - [x] Edit the title and the description from the card. The form sends only the fields that changed, so it doesn't touch the diagram.
  - [x] Delete from the card, which already asks for confirmation and shows the button only to the author. If it fails, show the reason and keep the card.

**Done when** a flow can be created, found with the search, edited and deleted, and another user doesn't see it.

### 4. Editor page

- [x] **4.1 Layout**
  - [x] Side menu, status bar with the title of the flow, and the diagram in the rest of the page.
- [x] **4.2 Open the flow**
  - [x] Wait for the saved session with `waitForToken()`, and call `loginAndWait()` only if there is none. Otherwise, the login would also open for somebody who is already signed in.
  - [x] Read `id` from the address and load the document once, with `readById`.
  - [x] Load its design in a `FlowCanvasExecution`. A new flow has no design yet and opens empty.
  - [x] If the document doesn't exist or belongs to another person, show the same message and a button to go back to the list. With the rule of 1.1, Firestore refuses both reads with `permission-denied`.
  - [x] If the design can't be loaded, for example because of an unknown node type, show a message and **don't allow saving**. The canvas is left empty, so saving would erase the flow.
  - [x] Set `canvas` of [function-catalog.service.ts](src/app/services/function-catalog.service.ts) to the canvas of the flow, and restore the previous one on leaving.
- [x] **4.3 Changes of session**
  - [x] If the session ends with the page open, keep the changes, don't allow saving and ask to sign in again.
  - [x] If another person signs in, go back to the list.
- [x] **4.4 Menu "OPCIONES"**
  - [x] "Guardar", "Agregar nodo", "Datos iniciales", "Revisar", "Editar datos", "Eliminar" and "Regresar a flujos".
  - [x] Hide with `visible: false` the ones that need the design while it isn't loaded.
- [x] **4.5 Save**
  - [x] Send `{ id, flow }` with `createUpdate()` and `searchFields: ['title', 'description']`. Without `searchFields`, the backend empties the search words and the flow can't be found any more.
  - [x] Use the constant `'flow'` and the id of the loaded document, not the values in the address.
  - [x] Read the document again before sending. If its `flow` isn't the text that was loaded or last saved, it was changed in another tab: ask whether to overwrite it.
  - [x] If that read is refused with `permission-denied`, the flow was deleted in another tab: ask whether to create it again, and send the title and the description too. The backend would create it without them.
  - [x] Don't start a save while another one is in progress.
  - [x] If it fails, say that it wasn't saved and why, and keep the changes as not saved.
  - [x] Save with Ctrl+S too.
- [x] **4.6 Changes not saved**
  - [x] Detect them by comparing the design with the last one saved, using `sortify` as [json-field.ts](src/app/components/fields/json-field/json-field.ts#L147-L164) does. Show it next to the title.
  - [x] Ask before leaving the page, with a `canDeactivate` guard in `src/app/guards`. It is the first one of the project. It uses an interface, `UnsavedChangesPage`, so any page can have it and it doesn't import this one.
  - [x] Set `canceledNavigationResolution: 'computed'` in [app.config.ts](src/app/app.config.ts). Without it, after answering "Cancelar" to the back button, the next back skipped the list and left the app.
  - [x] Warn when the tab is closed or reloaded, with `beforeunload`.
- [x] **4.7 Edit the data and delete**
  - [x] "Editar datos" opens the form of 3.4 and updates the title without loading the diagram again.
  - [x] "Eliminar" asks with `ConfirmDialogService` and goes back to the list, without asking about the changes not saved.

**Done when** a flow opens, is saved and opens again with the same design, and the address of another person's flow only shows the message.

### 5. Draw the diagram

- [x] **5.1 Component**
  - [x] Generate `components/flow-editor` with the input `canvas` and the output `changed`.
- [x] **5.2 Move and zoom**
  - [x] Put the arrows and the nodes in the same layer, with `translate` and `scale`.
  - [x] Function that converts a point of the screen to a point of the diagram. Everything in block 6 uses it.
  - [x] Drag the background to move, and use the wheel to zoom where the pointer is.
  - [x] Buttons to zoom in, zoom out and see the whole diagram.
  - [x] Show the whole diagram when the flow opens.
- [x] **5.3 Nodes**
  - [x] Box with the name and the marks of start and end.
  - [x] Its functions in order, one per line, and how many more there are when they don't fit.
- [x] **5.4 Arrows**
  - [x] Line with an arrowhead. The ones of kind `onError` are dashed and in another color.
  - [x] Text of the condition on the line.
  - [x] Wider invisible line on top, so they are easy to click.
- [x] **5.5 Empty flow**
  - [x] Text and button to add the first node.
- [x] **5.6 Safety and size**
  - [x] Show names and conditions with `{{ }}`, never with `innerHTML`, so that a text can't run code.
  - [x] Keep the styles of each component under 8 kB, or the production build fails. It warns from 4 kB.

**Done when** the sample flows of the library, [flow001.json](../common-ts/tests/flows/flow001.json) and [flow002.json](../common-ts/tests/flows/flow002.json), are drawn completely. The second one has an arrow from a node to itself.

### 6. Edit on the diagram

- [x] **6.1 Select**
  - [x] Select one node or arrow with a click, and nothing with a click on the background or Esc.
  - [x] Keep the id and not the object, because undo creates new objects.
  - [x] Show buttons to edit and delete next to what is selected. On a phone there is no keyboard.
- [x] **6.2 Add a node**
  - [x] From the menu, in the center of what is visible. With a double click on the background, at that point.
  - [x] Name it "Nodo 1", "Nodo 2"… with a size of 200 × 100. The defaults of the library are `Node <uuid>` and 400 × 200.
  - [x] Mark the first node as start.
- [x] **6.3 Move and resize**
  - [x] Use pointer events with `setPointerCapture` and `touch-action: none`, as [color-picker.ts](src/app/components/fields/color-picker/color-picker.ts) does.
  - [x] Move with `setXY()`, in steps of 10.
  - [x] Resize from the 8 controls with `dragControl()`, which already applies the minimum size.
  - [x] A click without moving is not a change.
- [x] **6.4 Connect**
  - [x] Drag from one of the 4 anchors to another node, with a temporary line. Use the anchor closest to the pointer, with `closestAnchor()`.
  - [x] When it ends in the same node, make sure that the two sides are different. `closestAnchorPair()` doesn't help here: it returns the left side twice.
  - [x] When it ends in the background, cancel.
- [x] **6.5 Delete**
  - [x] With the button or the Delete key, without asking, because it can be undone. The library also removes the arrows of a deleted node.
- [x] **6.6 Undo and redo**
  - [x] Keep a copy of the design after each change of nodes, arrows or initial data. A drag is only one change.
  - [x] Go back with `loadJson()`, waiting for each one to end before starting the next. Two at the same time throw an error.
  - [x] Buttons, Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y.
- [x] **6.7 Keyboard**
  - [x] Ignore the shortcuts while typing or with a dialog open. [mesh-scene-editor.ts](src/app/components/mesh-scene-editor/mesh-scene-editor.ts#L952-L1000) already does this: move its `isTextEntry()` to [HtmlUtil.ts](src/app/tools/HtmlUtil.ts) and use it in both.

**Done when** a flow with several nodes can be built using only the mouse, and also on a phone.

### 7. Dialogs

- [x] **7.1 Node**
  - [x] New dialog, opened with a double click on the node or with its edit button. It edits a copy and returns it only on accept.
  - [x] Name, "Es inicio" and "Es fin".
  - [x] List of functions in the order they run: add, edit, delete, move up and move down.
  - [ ] Node type, only when there is more than one. Not done, because today there is only one.
- [x] **7.2 Functions of a node**

  [function-dialog.ts](src/app/components/dynamic-variable-selector/function-dialog/function-dialog.ts) was made for functions used as a value. It only offers functions with outputs, so `emit` is missing, and it can't choose where the outputs are saved.
  - [x] Add to [function-catalog.service.ts](src/app/services/function-catalog.service.ts) a method that returns all the functions.
  - [x] Add an option to `FunctionDialogData` that offers all of them and shows their outputs. Without it, the dialog works as today.
  - [x] For each output, write the variable where it is saved, with the known variables (2.4) as suggestions. The current path picker isn't enough, because it can't write a new variable. It can be empty when the result isn't needed.
  - [x] Hide the test button for functions without outputs, because testing them fails.
  - [x] Check that the places that already use this dialog work as before.
- [x] **7.3 Arrow**
  - [x] New dialog, opened in the same way as the one of the node.
  - [x] When it is followed: if the node ends well (`onSuccess`) or if it fails (`onError`).
  - [x] Condition, with `app-composite-condition-editor` and the known variables (2.4).
  - [x] Side of the origin and of the destination.
- [x] **7.4 Initial data**
  - [x] "Datos iniciales" opens [json-node-dialog.ts](src/app/components/json-editor/json-leaf-editor/json-node-dialog/json-node-dialog.ts) with `canvas.model`. It needs no changes.

**Done when** `flow002.json` can be built from zero in the editor and, run in Node, the saved design ends with the data `{ counter: 3, lastCounter: 3, finished: true }`.

### 8. Check the flow

- [x] **8.1 Find the problems**
  - [x] Call `canvas.validate()` when the flow opens and after each change.
- [x] **8.2 Show them**
  - [x] "Revisar" opens a panel under the diagram with the errors first and then the warnings.
  - [x] A click on a problem selects its node or arrow and centers it.
  - [x] Mark the nodes and arrows with problems on the diagram.
- [x] **8.3 Save anyway**
  - [x] Allow saving a flow with problems, so that unfinished work isn't lost.

### 9. Final check

- [x] **9.1 Compile**
  - [x] `npx ngc -p tsconfig.app.json --noEmit`
  - [x] `npm run build`, which also checks the size of the styles.
- [x] **9.2a Tested in Chrome, with simulated session, Firestore and backend**

  This way nothing was written in the production database.
  - [x] Without a session, and with another user: the flow isn't in the list and its address doesn't open it.
  - [x] Sign out with the editor open and changes not saved, and sign in again.
  - [x] Delete the start node, save and open again. The same after moving the start to another node.
  - [x] Delete a variable of the initial data and save: it is still deleted.
  - [x] Edit the same flow in two tabs, and save a flow deleted in another tab.
  - [x] Leave with changes not saved: with the menu, with the back button and closing the tab.
  - [x] Undo and redo 40 times in a row.
  - [x] Draw, drag and save a flow of 100 nodes.
  - [x] Build `flow002.json` from zero with the dialogs, and run what was saved in Node.
  - [x] On a screen of the size of a phone, with touch: add, move, connect, zoom with two fingers, edit and delete.
- [ ] **9.2b Test at `https://localhost:4200/#/flows/all`, with a real session and the local backend running**
  - [ ] Create, find, edit, save, open again and delete a flow. This checks the rule, the indexes and the backend.
  - [ ] Open the address of a flow with another account.
  - [ ] Save after having the editor open for more than one hour, and do the same in another page.
  - [ ] Save a flow of more than 58 nodes, to check the new limit of the backend.
- [ ] **9.3 Finish**
  - [ ] Delete the test flows, because they are in the production database.
  - [ ] Check that `common-backend` 1.17.1 is deployed, and then publish.

## Later, not included

- Run the flow in the editor and show the active node. Before that:
  - Solve the pending bug in the [bugs.md of the library](../common-ts/bugs.md), about editing the functions of a node that failed.
  - Publish the library as 1.10.1 and update it here. The installed version lacks a fix, as [bugs.md](bugs.md) explains.
- Share a flow with other people, as rooms and clients do with `SharedWith`. It needs a rule and an index by `owners`.
- Import and export the design as a JSON file.
- Add functions and node types of this project, besides the ones of the library. With a second node type, add the field to choose it in the dialog of the node (7.1).
- A subdomain, as [guide.md](guide.md) explains.
