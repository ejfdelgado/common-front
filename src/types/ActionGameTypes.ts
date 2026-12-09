import { type BasicDataType } from "@services/firestore.service";
import { Point3D } from "./BodyTypes";

export interface RoomGameType extends BasicDataType {

}

export type GameActionType = "pos" | "mode";

export interface GameAction {
    type: GameActionType,
    data: any;
}

export interface SnapshotType {
    front: Point3D;
}