import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, Inject, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { importLibrary } from '@googlemaps/js-api-loader';
import { SimpleMapComponent } from '@components/simple-map/simple-map';
import { CustomLocation } from '@mytypes/fieldsTypes';
import { Subscription } from 'rxjs';
import { TranslatePipe } from 'src/app/pipes/translate.pipe';

export interface LocationFieldDialogData {
  location: CustomLocation | null;
  title?: string;
}

// Zoom used once a concrete address is shown
const DETAIL_ZOOM = 17;

export function hasCoordinates(location: CustomLocation | null | undefined): boolean {
  return (
    location != null &&
    typeof location.lat === 'number' &&
    typeof location.lng === 'number' &&
    Number.isFinite(location.lat) &&
    Number.isFinite(location.lng)
  );
}

@Component({
  selector: 'app-location-field-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    SimpleMapComponent,
    TranslatePipe,
  ],
  templateUrl: './location-field-dialog.html',
  styleUrls: ['./location-field-dialog.scss', '../../../../assets/css/popups.css'],
})
export class LocationFieldDialogComponent implements OnDestroy {
  // Working copy: the caller's object is never touched, so Cancel leaves it as it was
  draft: CustomLocation;
  mapOptions: google.maps.MapOptions;
  busy = false;
  errorKey: string | null = null;

  private map: google.maps.Map | null = null;
  private marker: google.maps.marker.AdvancedMarkerElement | null = null;
  private geocoder: google.maps.Geocoder | null = null;
  private mapListeners: google.maps.MapsEventListener[] = [];
  private keydownSub: Subscription;

  constructor(
    public dialogRef: MatDialogRef<LocationFieldDialogComponent, CustomLocation | null>,
    @Inject(MAT_DIALOG_DATA) public data: LocationFieldDialogData,
    public cdr: ChangeDetectorRef,
  ) {
    const source = data.location;
    this.draft = {
      formattedAddress: source?.formattedAddress ?? '',
      complement: source?.complement ?? '',
      lat: source?.lat as number,
      lng: source?.lng as number,
    };
    this.mapOptions = {
      mapTypeId: 'roadmap',
      disableDoubleClickZoom: true, // double click picks a place instead of zooming
      zoomControl: true,
      clickableIcons: false,
    };
    if (hasCoordinates(this.draft)) {
      this.mapOptions.center = { lat: this.draft.lat, lng: this.draft.lng };
    } else {
      // Nothing to show yet: start zoomed out
      this.mapOptions.zoom = 5;
    }
    this.keydownSub = this.dialogRef.keydownEvents().subscribe((event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.cancel();
      }
    });
  }

  get hasCoordinates(): boolean {
    return hasCoordinates(this.draft);
  }

  async onMapReady(map: google.maps.Map) {
    this.map = map;
    this.mapListeners.push(
      map.addListener('dblclick', (event: google.maps.MapMouseEvent) => {
        if (event.latLng) {
          this.reverseGeocode(event.latLng.lat(), event.latLng.lng());
        }
      }),
    );
    if (this.hasCoordinates) {
      await this.placeMarker(this.draft.lat, this.draft.lng);
    } else if (this.draft.formattedAddress.trim()) {
      // An address without coordinates: locate it right away
      await this.search();
    }
  }

  ngOnDestroy() {
    this.keydownSub.unsubscribe();
    this.mapListeners.forEach((listener) => listener.remove());
    this.mapListeners = [];
    if (this.marker) {
      this.marker.map = null;
      this.marker = null;
    }
  }

  private async getGeocoder(): Promise<google.maps.Geocoder> {
    if (!this.geocoder) {
      const { Geocoder } = await importLibrary('geocoding');
      this.geocoder = new Geocoder();
    }
    return this.geocoder;
  }

  private async placeMarker(lat: number, lng: number) {
    if (!this.map) {
      return;
    }
    const position = { lat, lng };
    if (!this.marker) {
      const { AdvancedMarkerElement } = await importLibrary('marker');
      this.marker = new AdvancedMarkerElement({ map: this.map, position });
    } else {
      this.marker.position = position;
    }
    this.map.panTo(position);
  }

  // Address -> coordinates (search icon or Enter)
  async search() {
    const address = this.draft.formattedAddress.trim();
    if (!address || this.busy) {
      return;
    }
    this.setBusy(true);
    try {
      const geocoder = await this.getGeocoder();
      const { results } = await geocoder.geocode({ address });
      const first = results[0];
      if (!first) {
        this.errorKey = 'locationField.notFound';
        return;
      }
      const location = first.geometry.location;
      this.draft.lat = location.lat();
      this.draft.lng = location.lng();
      await this.placeMarker(this.draft.lat, this.draft.lng);
      if (first.geometry.viewport) {
        this.map?.fitBounds(first.geometry.viewport);
      } else {
        this.map?.setZoom(DETAIL_ZOOM);
      }
    } catch (err) {
      // ZERO_RESULTS comes back as a rejected promise
      console.error('Geocoding failed', err);
      this.errorKey = 'locationField.notFound';
    } finally {
      this.setBusy(false);
    }
  }

  // Coordinates -> address (double click on the map)
  async reverseGeocode(lat: number, lng: number) {
    if (this.busy) {
      return;
    }
    // The coordinates are the clicked point, not the snapped geocoder result
    this.draft.lat = lat;
    this.draft.lng = lng;
    await this.placeMarker(lat, lng);
    this.setBusy(true);
    try {
      const geocoder = await this.getGeocoder();
      const { results } = await geocoder.geocode({ location: { lat, lng } });
      const first = results[0];
      if (first) {
        this.draft.formattedAddress = first.formatted_address;
      } else {
        this.errorKey = 'locationField.noAddress';
      }
    } catch (err) {
      console.error('Reverse geocoding failed', err);
      this.errorKey = 'locationField.noAddress';
    } finally {
      this.setBusy(false);
    }
  }

  onAddressKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.search();
    }
  }

  private setBusy(busy: boolean) {
    this.busy = busy;
    if (busy) {
      this.errorKey = null;
    }
    // Zoneless app: map and geocoder callbacks don't trigger change detection
    this.cdr.detectChanges();
  }

  cancel() {
    this.dialogRef.close(null);
  }

  accept() {
    this.dialogRef.close({
      formattedAddress: this.draft.formattedAddress.trim(),
      complement: this.draft.complement.trim(),
      lat: this.draft.lat,
      lng: this.draft.lng,
    });
  }
}
