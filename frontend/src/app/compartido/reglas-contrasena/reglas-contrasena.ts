import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { reglasDeContrasena } from '../../core/formularios/validadores';

/** Las 5 reglas de la contraseña con el estado de cada una en vivo. */
@Component({
  selector: 'app-reglas-contrasena',
  imports: [MatIcon],
  templateUrl: './reglas-contrasena.html',
  styleUrl: './reglas-contrasena.scss',
})
export class ReglasContrasena {
  readonly valor = input('');
  readonly idLista = input('reglas-contrasena');

  protected readonly reglas = computed(() => {
    const estado = reglasDeContrasena(this.valor());
    return [
      { texto: '8 a 64 caracteres', cumple: estado.longitud },
      { texto: 'Mayúscula', cumple: estado.mayuscula },
      { texto: 'Minúscula', cumple: estado.minuscula },
      { texto: 'Número', cumple: estado.numero },
      { texto: 'Carácter especial', cumple: estado.especial },
    ];
  });
}
