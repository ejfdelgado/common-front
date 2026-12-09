import { type BasicDataType } from "@services/firestore.service";
import { Point2D, Point3D } from "./BodyTypes";

export interface RoomGameType extends BasicDataType {

}

export type GameActionType = "pos" | "mode";

export interface GameAction {
    type: GameActionType,
    data: any;
}

export interface SnapshotType {
    front: Point3D;
    canvasSize: Point2D;
    imageType: string;// for example 'image/png', 'image/jpeg' or 'image/webp'
    // Quality 0..100 (100 = best). Only used by lossy types (jpeg, webp); png ignores it
    compression: number;
}