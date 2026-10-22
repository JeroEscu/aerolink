import { ValidateBy, ValidationArguments } from 'class-validator';

/**
 * Decorador de class-validator a partir de una función de las reglas de
 * `common/validaciones/`. El mensaje va en español y puede depender
 * del objeto validado.
 */
export function Cumple(
  validar: (valor: unknown, args: ValidationArguments) => boolean,
  mensaje: string | ((args: ValidationArguments) => string),
) {
  return ValidateBy({
    name: 'cumple',
    validator: {
      validate: (valor: unknown, args?: ValidationArguments) =>
        validar(valor, args as ValidationArguments),
      defaultMessage: (args?: ValidationArguments) =>
        typeof mensaje === 'string'
          ? mensaje
          : mensaje(args as ValidationArguments),
    },
  });
}
