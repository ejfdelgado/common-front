# Flow diagrams: list page and editor page

Tasks to create, edit and delete flow diagrams of `ejfdelgado-common-ts` in this project, with pages built like the ones of [books](src/app/pages/books). Nothing is developed yet.

| Page | Address | New component | Based on |
|---|---|---|---|
| List of flows | `#/flows/all` | `pages/flows/flow-collection` | [book-collection](src/app/pages/books/book-collection/book-collection.ts) |
| Flow editor | `#/flows/this?col=flow&id=…` | `pages/flows/flow-single` | Layout of [book-single](src/app/pages/books/book-single/book-single.ts), menu and save of [document-single](src/app/pages/documents/document-single/document-single.ts) |

The diagram itself is a third component, `components/flow-editor`, used by the editor page.

## To decide before starting

- [ ] **Who can see the flows.** The tasks assume the same as books: the list shows everybody's flows once you sign in, a shared link opens without signing in, and only the owner can change or delete a flow. If each person should see only their own flows, as in `docs`, these tasks change:
  - 1.1: use the rule of `pro-document`.
  - 1.2: also create the two indexes by `author` described in [guide.md](guide.md).
  - 3.2: remove the share buttons.
  - 3.3: add `author: this.user?.uid` to the paging.
  - 4.2: sign in before reading the flow.
- [ ] **Whether to raise the request limit of the backend (task 1.3).** `common-backend` rejects requests over 100 KB, which is a flow of about 58 nodes with 3 functions each. The tasks assume raising it to 1 MB, which means deploying `common-backend`. Without it, everything else works up to that size.

## How it is built

- **One Firestore document per flow**, in the collection `flow` (`pro-flow` in Firestore). It has the data of the card (title, image, description) and a text field, `flow`, with the design.
- **The design is `{ id, nodes, arrows, model }`**, where `model` is the initial data of the flow. These are only some of the keys of `canvas.getJson()`; the others are the state of a run and must not be saved. With them, a flow whose start node was deleted can't be opened again, and one whose start was moved to another node still starts at the old one.
- **The design is saved as JSON text, not as an object.** The backend merges objects when it saves, so a variable deleted from the initial data would come back. Firestore also allows 20 levels of nesting at most, and 4 functions nested in each other exceed them.
- **No new dependencies.** Nodes are HTML and arrows are one SVG. `FlowBox`, from the library, already calculates anchors, sizes and resizing.
- **It is saved with a button**, without live updates, because a live update would replace what is being edited.
- **Texts are in Spanish**, written in the templates as in books. As with books, no other page links to the list.

**Careful when testing:** both environments use `env: "pro"`, so what is created from localhost is saved in the production collections.

## Tasks

They are in order of development. Task 1.3 can wait until the end.

### 1. Firestore, backend and session

- [ ] **1.1 Read rule**
  - [ ] Add it to [firestoreRules.txt](config/firestoreRules.txt), next to `pro-book_collection`:
    ```
    match /pro-flow/{document=**} {
      allow read: if true;
    }
    ```
  - [ ] Publish the rules in the Firebase console. Nothing in this repository deploys them.
- [ ] **1.2 Search index**
  - [ ] Create it for `pro-flow`: `[] search, updated (desc), __name__ (desc)`.
- [ ] **1.3 Request limit, in `common-backend`**
  - [ ] Change line 62 of [app.ts](../common-backend/src/app.ts#L62) to `express.json({ limit: '1mb' })`. A Firestore document can't be bigger than that either.
  - [ ] Raise the version, then build and publish the image.
  - [ ] Set the new image in `common_backend_image`, in [env.pro.tfvars](../common-infra/env.pro.tfvars), and apply terraform.
- [ ] **1.4 Keep the session valid while editing**

  The token sent to the backend is requested only when signing in, and it expires after one hour. From then on the backend takes the user as anonymous and refuses to save with a 401, an error that the app doesn't show by itself. A flow created at that moment would have no owner.
  - [ ] In [auth.interceptor.ts](src/app/interceptors/auth.interceptor.ts), when there is a session, send the result of `user.getIdToken()` instead of the stored token. It returns the current token and renews it only when it has expired.
  - [ ] If the token can't be renewed, make the request fail instead of sending it as anonymous.
  - [ ] Check signing in, signing out and another page that saves, because this changes the requests of the whole app. It also fixes the same problem in the other pages.

### 2. Types and pure functions

New file `src/app/tools/FlowTools.ts`. It must import Angular services only with `import type`, so that it can run in Node (2.5).

- [ ] **2.1 Document and design**
  - [ ] Type `FlowDataType`: `BasicDataType` plus `image?`, `flow?` and `owners?`.
  - [ ] Function that takes the design from a canvas, with only its four keys.
  - [ ] Function that loads the text of a document in a canvas. Without text, the canvas is empty. With text that isn't valid, it throws an error that the page can show.
- [ ] **2.2 Drawing**
  - [ ] Path of an arrow: a curve that leaves one anchor and enters the other following their `normal`.
  - [ ] Arrow from a node to itself: it goes around the box.
  - [ ] Several arrows between the same two anchors: separated, so each one can be seen and clicked. The library allows them.
  - [ ] Position of the text of an arrow.
  - [ ] Rectangle that contains all the nodes, to center the diagram.
- [ ] **2.3 Texts**
  - [ ] Function of a node, such as `counter = increment(counter)`, using `dynamicVariableToText`.
  - [ ] Condition of an arrow, such as `counter < 3`, using `compositeConditionToText`. It is empty when the arrow has no conditions.
  - [ ] Problems found by `validate()`, in Spanish, from their `code` and with the name of the node. The messages of the library are in English and identify the nodes by id.
- [ ] **2.4 Known variables**
  - [ ] Function that returns the JSON for the variable pickers, which only offer paths that already exist in it. It has the initial data, the variables where the functions save their outputs, and `lastError` (`nodeId`, `errorMessage`, `timestamp`), which the engine fills in when a node fails.
  - [ ] Build it on a copy, without changing `canvas.model`.
- [ ] **2.5 Test script**
  - [ ] Create `src/app/tools/FlowTools.test.ts`, a plain script like [solvePnP.test.ts](src/app/tools/solvePnP.test.ts), because the project has no tests configured. To run it:
    ```
    npx esbuild src/app/tools/FlowTools.test.ts --bundle --platform=node --format=esm --tsconfig=tsconfig.json --outfile=/tmp/flow-tools.mjs && node /tmp/flow-tools.mjs
    ```
  - [ ] Cases: empty flow, save and load again, delete the start node, move the start to another node, arrow to the same node, two arrows between the same anchors.

### 3. List page

- [ ] **3.1 Components and routes**
  - [ ] Generate both pages:
    ```
    npx ng generate component --standalone --skip-tests pages/flows/flow-collection
    npx ng generate component --standalone --skip-tests pages/flows/flow-single
    ```
  - [ ] Add `flows/all` and `flows/this` to [app.routes.ts](src/app/app.routes.ts#L50-L58) with `loadComponent`, next to the ones of books.
- [ ] **3.2 Copy the list of books**
  - [ ] Copy the template, the styles and the class, with `MODEL_NAME = 'flow'` and the title "Flujos".
  - [ ] Keep the search, "Ver más", opening a card, and sharing by link and QR with the path `/flows/this`.
  - [ ] Remove what the class doesn't use: `liveSubscription`, `http`, `fileSrv` and `locationSrv`.
- [ ] **3.3 Load the list**
  - [ ] Page as in books: 20 at a time, the last updated first.
  - [ ] When it fails, show a message and log the error. Books hides it, so a missing index or rule looks like an empty list.
  - [ ] Show different texts when there are no flows yet and when the search finds nothing.
- [ ] **3.4 Create**
  - [ ] Menu option "Agregar flujo". It calls `loginAndWait()` before opening the form, because the backend accepts documents without a session, and those can be changed or deleted by anybody.
  - [ ] Same form as books (Título, Imagen, Descripción), with the images in `flows/${user.uid}/…`. Define it in `pages/flows/flow-form.ts`, because the editor page uses it too (4.7).
  - [ ] After creating a flow, open it in the editor.
- [ ] **3.5 Edit the data and delete**
  - [ ] Edit the title, the image and the description from the card. The form sends only the fields that changed, so it doesn't touch the diagram.
  - [ ] Delete from the card, which already asks for confirmation and shows the button only to the author. If it fails, show the reason and keep the card.

**Done when** a flow can be created, found with the search, edited, shared and deleted.

### 4. Editor page

- [ ] **4.1 Layout**
  - [ ] Side menu, status bar with the title of the flow, and the diagram in the rest of the page.
- [ ] **4.2 Open the flow**
  - [ ] Read `id` from the address and load the document once, with `readById`.
  - [ ] Load its design in a `FlowCanvasExecution`. A new flow has no design yet and opens empty.
  - [ ] If the document doesn't exist, show a message and a button to go back to the list.
  - [ ] If the design can't be loaded, for example because of an unknown node type, show a message and **don't allow saving**. The canvas is left empty, so saving would erase the flow.
  - [ ] Set `canvas` of [function-catalog.service.ts](src/app/services/function-catalog.service.ts) to the canvas of the flow, and restore the previous one on leaving.
- [ ] **4.3 Who can edit**
  - [ ] Allow editing only if the user is in `owners`. For the others, the diagram can be moved and zoomed but not changed.
  - [ ] Calculate it again when the session changes: when the page loads, the user isn't known yet.
- [ ] **4.4 Menu "OPCIONES"**
  - [ ] Only for the owner: "Guardar", "Agregar nodo", "Datos iniciales", "Editar datos" and "Eliminar". Hide them from the others with `visible: false`.
  - [ ] For everybody: "Revisar" and "Regresar a flujos".
- [ ] **4.5 Save**
  - [ ] Send `{ id, flow }` with `createUpdate()` and `searchFields: ['title', 'description']`. Without `searchFields`, the backend empties the search words and the flow can't be found any more.
  - [ ] Use the constant `'flow'` and the id of the loaded document, not the values in the address.
  - [ ] Read the document again before sending. If its `flow` isn't the text that was loaded or last saved, it was changed in another tab: ask whether to overwrite it.
  - [ ] If the document no longer exists, ask whether to create it again, and send the title, the image and the description too. The backend would create it without them.
  - [ ] Don't start a save while another one is in progress.
  - [ ] If it fails, say that it wasn't saved and why, and keep the changes as not saved.
  - [ ] Save with Ctrl+S too.
- [ ] **4.6 Changes not saved**
  - [ ] Detect them by comparing the design with the last one saved, using `sortify` as [json-field.ts](src/app/components/fields/json-field/json-field.ts#L147-L164) does. Show it next to the title.
  - [ ] Ask before leaving the page, with a `canDeactivate` guard in `src/app/guards`. It is the first one of the project. Import the page with `import type`, so that it is still loaded only when somebody opens it.
  - [ ] Warn when the tab is closed or reloaded, with `beforeunload`.
- [ ] **4.7 Edit the data and delete**
  - [ ] "Editar datos" opens the form of 3.4 and updates the title without loading the diagram again.
  - [ ] "Eliminar" asks with `ConfirmDialogService` and goes back to the list, without asking about the changes not saved.

**Done when** a flow opens, is saved and opens again with the same design, and somebody who isn't the owner can only look at it.

### 5. Draw the diagram

- [ ] **5.1 Component**
  - [ ] Generate `components/flow-editor` with the inputs `canvas` and `readonly`, and the output `changed`.
- [ ] **5.2 Move and zoom**
  - [ ] Put the arrows and the nodes in the same layer, with `translate` and `scale`.
  - [ ] Function that converts a point of the screen to a point of the diagram. Everything in block 6 uses it.
  - [ ] Drag the background to move, and use the wheel to zoom where the pointer is.
  - [ ] Buttons to zoom in, zoom out and see the whole diagram.
  - [ ] Show the whole diagram when the flow opens.
- [ ] **5.3 Nodes**
  - [ ] Box with the name and the marks of start and end.
  - [ ] Its functions in order, one per line, and how many more there are when they don't fit.
- [ ] **5.4 Arrows**
  - [ ] Line with an arrowhead. The ones of kind `onError` are dashed and in another color.
  - [ ] Text of the condition on the line.
  - [ ] Wider invisible line on top, so they are easy to click.
- [ ] **5.5 Empty flow**
  - [ ] Text and button to add the first node, or only a text when it can't be edited.
- [ ] **5.6 Safety and size**
  - [ ] Show names and conditions with `{{ }}`, never with `innerHTML`, because users write them and other people see them.
  - [ ] Keep the styles of each component under 8 kB, or the production build fails. It warns from 4 kB.

**Done when** the sample flows of the library, [flow001.json](../common-ts/tests/flows/flow001.json) and [flow002.json](../common-ts/tests/flows/flow002.json), are drawn completely. The second one has an arrow from a node to itself.

### 6. Edit on the diagram

- [ ] **6.1 Select**
  - [ ] Select one node or arrow with a click, and nothing with a click on the background or Esc.
  - [ ] Keep the id and not the object, because undo creates new objects.
  - [ ] Show buttons to edit and delete next to what is selected. On a phone there is no keyboard.
- [ ] **6.2 Add a node**
  - [ ] From the menu, in the center of what is visible. With a double click on the background, at that point.
  - [ ] Name it "Nodo 1", "Nodo 2"… with a size of 200 × 100. The defaults of the library are `Node <uuid>` and 400 × 200.
  - [ ] Mark the first node as start.
- [ ] **6.3 Move and resize**
  - [ ] Use pointer events with `setPointerCapture` and `touch-action: none`, as [color-picker.ts](src/app/components/fields/color-picker/color-picker.ts) does.
  - [ ] Move with `setXY()`, in steps of 10.
  - [ ] Resize from the 8 controls with `dragControl()`, which already applies the minimum size.
  - [ ] A click without moving is not a change.
- [ ] **6.4 Connect**
  - [ ] Drag from one of the 4 anchors to another node, with a temporary line. Use the anchor closest to the pointer, with `closestAnchor()`.
  - [ ] When it ends in the same node, make sure that the two sides are different. `closestAnchorPair()` doesn't help here: it returns the left side twice.
  - [ ] When it ends in the background, cancel.
- [ ] **6.5 Delete**
  - [ ] With the button or the Delete key, without asking, because it can be undone. The library also removes the arrows of a deleted node.
- [ ] **6.6 Undo and redo**
  - [ ] Keep a copy of the design after each change of nodes, arrows or initial data. A drag is only one change.
  - [ ] Go back with `loadJson()`, waiting for each one to end before starting the next. Two at the same time throw an error.
  - [ ] Buttons, Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y.
- [ ] **6.7 Keyboard**
  - [ ] Ignore the shortcuts while typing or with a dialog open. [mesh-scene-editor.ts](src/app/components/mesh-scene-editor/mesh-scene-editor.ts#L952-L1000) already does this: move its `isTextEntry()` to [HtmlUtil.ts](src/app/tools/HtmlUtil.ts) and use it in both.

**Done when** a flow with several nodes can be built using only the mouse, and also on a phone.

### 7. Dialogs

- [ ] **7.1 Node**
  - [ ] New dialog, opened with a double click on the node or with its edit button. It edits a copy and returns it only on accept.
  - [ ] Name, "Es inicio" and "Es fin".
  - [ ] List of functions in the order they run: add, edit, delete, move up and move down.
  - [ ] Node type, only when there is more than one. Today there is only one.
- [ ] **7.2 Functions of a node**

  [function-dialog.ts](src/app/components/dynamic-variable-selector/function-dialog/function-dialog.ts) was made for functions used as a value. It only offers functions with outputs, so `emit` is missing, and it can't choose where the outputs are saved.
  - [ ] Add to [function-catalog.service.ts](src/app/services/function-catalog.service.ts) a method that returns all the functions.
  - [ ] Add an option to `FunctionDialogData` that offers all of them and shows their outputs. Without it, the dialog works as today.
  - [ ] For each output, write the variable where it is saved, with the known variables (2.4) as suggestions. The current path picker isn't enough, because it can't write a new variable. It can be empty when the result isn't needed.
  - [ ] Hide the test button for functions without outputs, because testing them fails.
  - [ ] Check that the places that already use this dialog work as before.
- [ ] **7.3 Arrow**
  - [ ] New dialog, opened in the same way as the one of the node.
  - [ ] When it is followed: if the node ends well (`onSuccess`) or if it fails (`onError`).
  - [ ] Condition, with `app-composite-condition-editor` and the known variables (2.4).
  - [ ] Side of the origin and of the destination.
- [ ] **7.4 Initial data**
  - [ ] "Datos iniciales" opens [json-node-dialog.ts](src/app/components/json-editor/json-leaf-editor/json-node-dialog/json-node-dialog.ts) with `canvas.model`. It needs no changes.

**Done when** `flow002.json` can be built from zero in the editor and, run in Node, the saved design ends with the data `{ counter: 3, lastCounter: 3, finished: true }`.

### 8. Check the flow

- [ ] **8.1 Find the problems**
  - [ ] Call `canvas.validate()` when the flow opens and after each change.
- [ ] **8.2 Show them**
  - [ ] "Revisar" opens a panel under the diagram with the errors first and then the warnings.
  - [ ] A click on a problem selects its node or arrow and centers it.
  - [ ] Mark the nodes and arrows with problems on the diagram.
- [ ] **8.3 Save anyway**
  - [ ] Allow saving a flow with problems, so that unfinished work isn't lost.

### 9. Final check

- [ ] **9.1 Compile**
  - [ ] `npx ngc -p tsconfig.app.json --noEmit`
  - [ ] `npm run build`, which also checks the size of the styles.
- [ ] **9.2 Test at `https://localhost:4200/#/flows/all`, with the backend running**
  - [ ] Without a session, and with a user who isn't the owner.
  - [ ] Delete the start node, save and open again. Do the same after moving the start to another node.
  - [ ] Delete a variable of the initial data, save and open again: it is still deleted.
  - [ ] Save after having the editor open for more than one hour.
  - [ ] Edit the same flow in two tabs, and save a flow deleted in another tab.
  - [ ] Leave with changes not saved: with the menu, with the back button and closing the tab.
  - [ ] Press undo and redo many times quickly.
  - [ ] Save a flow of more than 58 nodes, once 1.3 is deployed.
  - [ ] Load a saved design with `loadJson()` of the library, in Node.
- [ ] **9.3 Finish**
  - [ ] Delete the test flows, because they are in production.
  - [ ] Publish.

## Later, not included

- Run the flow in the editor and show the active node. Before that:
  - Solve the pending bug of [bugs.md](../common-ts/bugs.md), about editing the functions of a node that failed.
  - Publish a new version of `ejfdelgado-common-ts`. The one installed doesn't have the fix of commit `0c2b026`, although both say 1.10.0.
- Import and export the design as a JSON file.
- Make the image of the card from the diagram.
- Add functions and node types of this project, besides the ones of the library.
- A subdomain, as [guide.md](guide.md) explains.
