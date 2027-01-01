import { Injectable } from '@angular/core';
import {
  DynamicVariableRef,
  FlowCanvasExecution,
  FlowCatalogFunction,
  resolveDynamicVariableAsync,
} from 'ejfdelgado-common-ts';

// Functions offered when a dynamic variable is a function (type FUN). By default, the built-in
// ones of ejfdelgado-common-ts. To offer more, register them once with
// canvas.registerDomain(...), or set canvas to the one of the flow being edited.
@Injectable({
  providedIn: 'root',
})
export class FunctionCatalogService {
  canvas = new FlowCanvasExecution();

  // The functions a node can run
  getFunctions(): FlowCatalogFunction[] {
    return this.canvas.getFunctionCatalog();
  }

  // Only the functions with outputs, as the value of a FUN is its first output
  getValueFunctions(): FlowCatalogFunction[] {
    return this.getFunctions().filter((item) => item.outputs.length > 0);
  }

  // Runs the function of a FUN with the data of json and returns its value. Nothing is written
  // in json, but the function itself may have other effects. Rejects if it fails.
  run(ref: DynamicVariableRef, json: any): Promise<any> {
    return resolveDynamicVariableAsync(ref, json, (name) => this.canvas.getFunctionExecutor(name));
  }
}
