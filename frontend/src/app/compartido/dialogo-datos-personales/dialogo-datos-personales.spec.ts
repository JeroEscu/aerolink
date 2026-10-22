import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { DialogoDatosPersonales } from './dialogo-datos-personales';

/** Fragmentos literales del texto de autorización de tratamiento de datos personales. */
const TEXTO_APROBADO = [
  'Tratamiento de datos personales',
  'Al crear tu cuenta autorizas a Aerolink a recolectar, almacenar y usar tus datos personales según la Ley 1581 de 2012 y sus decretos reglamentarios.',
  'Qué datos tratamos.',
  'Tipo y número de documento, nombres y apellidos, fecha y lugar de nacimiento, dirección de facturación, género, correo electrónico, nombre de usuario e imagen de perfil, si la cargas.',
  'Para qué los usamos.',
  'Crear y administrar tu cuenta y verificar tu identidad al ingresar.',
  'Gestionar tus búsquedas, reservas, compras, tiquetes y check-in.',
  'Enviarte correos sobre tu cuenta, por ejemplo para recuperar la contraseña.',
  'Enviarte noticias y promociones solo si te suscribes; puedes cancelar la suscripción cuando quieras desde tu perfil.',
  'Tus derechos.',
  'Puedes conocer, actualizar y rectificar tus datos, pedir prueba de esta autorización, ser informado sobre su uso, revocar la autorización y pedir que se supriman cuando no exista un deber legal o contractual de conservarlos.',
  'Datos de menores de edad.',
  'Si eres menor de 18 años, tu representante legal debe conocer y aceptar esta autorización.',
  'Aerolink es un proyecto académico del Laboratorio de Software de la Universidad Tecnológica de Pereira. Los datos se usan solo dentro del sistema y no se comparten con terceros.',
  'Entendido',
];

describe('DialogoDatosPersonales', () => {
  let ref: MatDialogRef<DialogoDatosPersonales>;

  beforeEach(async () => {
    ref = TestBed.inject(MatDialog).open(DialogoDatosPersonales);
    await new Promise((r) => setTimeout(r, 0));
  });

  afterEach(() => ref.close());

  it('HU-1.8: contiene el texto aprobado, sin cambios', () => {
    const contenedor = document.querySelector('mat-dialog-container') as HTMLElement;
    const texto = (contenedor.textContent ?? '').replace(/\s+/g, ' ');
    for (const fragmento of TEXTO_APROBADO) {
      expect(texto, fragmento).toContain(fragmento);
    }
  });

  it('el título es un encabezado y «Entendido» es un botón', () => {
    const contenedor = document.querySelector('mat-dialog-container') as HTMLElement;
    expect(contenedor.querySelector('h2')?.textContent).toContain(
      'Tratamiento de datos personales',
    );
    expect(contenedor.querySelector('button')?.textContent).toContain('Entendido');
  });
});
