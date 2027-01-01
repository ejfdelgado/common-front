import { FormDataType } from '@components/dialog-form/dialog-form.component';
import { FirestoreConfigDataType } from '@services/firestore.service';
import { FlowDataType } from '@tools/FlowTools';

export const FLOW_COLLECTION = 'flow';

// They must go in each save, also in the ones of the diagram: without them, the backend empties the
// search words of the document
export const FLOW_SEARCH_FIELDS = ['title', 'description'];

export const FLOW_SAVE_CONFIG: FirestoreConfigDataType = {
  autoAuthor: true,
  searchFields: FLOW_SEARCH_FIELDS,
};

// The form of the data shown in the card, to create a flow or to edit it. It doesn't touch the
// diagram: it only sends the fields that change.
export function getFlowForm(flow?: FlowDataType | null): FormDataType {
  return {
    title: flow ? 'Actualizar' : 'Crear',
    autoAuthor: true,
    modelName: FLOW_COLLECTION,
    searchFields: FLOW_SEARCH_FIELDS,
    fields: [
      { label: 'Título', type: 'text', key: 'title', required: true },
      {
        label: 'Descripción',
        type: 'contenteditable',
        key: 'description',
        contenteditable: { minHeight: '10em', maxHeight: '20em' },
      },
    ],
    model: flow
      ? { id: flow.id, title: flow.title, description: flow.description }
      : { title: '', description: '' },
  };
}
