import {Injectable} from "@angular/core";
import {AbstractStorageService} from "./abstract-storage.service";

@Injectable({
  providedIn: 'root'
})
export class AppStorageService extends AbstractStorageService {
}
