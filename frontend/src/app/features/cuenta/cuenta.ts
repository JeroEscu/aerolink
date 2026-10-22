import { Component } from '@angular/core';
import { TarjetaContrasena } from '../../compartido/tarjeta-contrasena/tarjeta-contrasena';

/** «Mi cuenta» de root (HU-4.8): solo cambiar la contraseña; root no tiene datos, foto ni suscripción. */
@Component({
  selector: 'app-cuenta',
  imports: [TarjetaContrasena],
  templateUrl: './cuenta.html',
  styleUrl: './cuenta.scss',
})
export class Cuenta {}
