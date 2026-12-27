// The words an expense is named with in Spanish: see Kind in lib/guess.ts. More than one of a thing is known without a star.

import type { Kind } from "../lib/guess.ts";

export const KINDS: readonly Kind[] = [
  ["lavadora nevera lavavajillas aspiradora microondas cafetera", "🔌", "electronics"], ["suscripción suscripciones", "☁️", "subscription"],
  ["pizza pizzería", "🍕", "food"], ["sushi ramen", "🍣", "food"], ["hamburgues*", "🍔", "food"],
  ["café cafetería cortado merienda", "☕️", "food"], ["cerveza caña birra", "🍺", "food"], ["vino bodega", "🍷", "food"], ["copa cóctel cócteles bar", "🍸", "food"],
  ["desayuno panadería churros brunch", "🥐", "food"], ["cena cenar almuerzo comida comer restaurante menú tapas", "🍽️", "food"],
  ["helado heladería postre", "🍦", "food"], ["tarta pastel pasteles", "🍰", "food"], ["barbacoa parrilla parrillada asado", "🍖", "food"],
  ["supermercado súper mercado mercadona frutería verdulería carnicería pescadería alimentación", "🛒", "groceries"],
  ["taxi cabify", "🚕", "transport"], ["tren renfe cercanías", "🚆", "transport"], ["vuelo avión aviones aeropuerto aerolínea", "✈️", "transport"],
  ["autobús autobuses bus metro tranvía guagua", "🚌", "transport"], ["gasolina gasolinera diésel gasoil combustible", "⛽️", "transport"],
  ["aparcamiento aparcar parking coche peaje", "🚗", "transport"], ["ferry barco", "⛴️", "transport"],
  ["hotel hostal albergue", "🏨", "hotel"], ["cabaña villa rural", "🏡", "hotel"], ["alquiler piso hipoteca", "🏠", "rent"],
  ["luz electricidad agua gas internet calefacción wifi factura", "💡", "utilities"],
  ["cine película", "🍿", "entertainment"], ["concierto festival", "🎸", "entertainment"], ["museo teatro exposición ópera", "🎭", "entertainment"],
  ["karaoke", "🎤", "entertainment"], ["bolos bolera", "🎳", "entertainment"], ["esquí esquiar snowboard patinaje", "⛷️", "entertainment"],
  ["regalo flores cumpleaños ramo", "🎁", "gift"], ["fiesta discoteca", "🎉", "entertainment"],
  ["farmacia médico médica medicina medicamento dentista hospital clínica fisio*", "💊", "healthcare"], ["gimnasio gym yoga piscina", "🏋️", "healthcare"],
  ["gato gata perro perra veterinario veterinaria mascota pienso", "🐾", "pet"],
  ["reparación reparaciones fontanero electricista herramienta ferretería", "🛠️", "maintenance"],
  ["ropa camisa camiseta chaqueta vestido pantalón pantalones abrigo", "👕", "fashion"], ["zapato zapatilla botas", "👟", "fashion"],
  ["portátil portátiles ordenador auriculares cargador", "💻", "electronics"], ["móvil móviles teléfono", "📱", "electronics"],
  ["libro curso matrícula colegio escuela universidad clase", "📚", "education"],
  ["sueldo nómina salario", "💰", "salary"], ["acciones dividendo inversión inversiones", "📈", "investments"],
  ["guardería juguete pañales niñera canguro", "🧸", "family"],
  // "La compra" is the groceries, and a purchase of anything else has said above of what.
  ["compra", "🛒", "groceries"],
  // Only a picture: there is no category of ours for these.
  ["viaje vacaciones", "🧳"], ["seguro", "🛡️"], ["cripto*", "🪙"], ["ingreso", "💰"], ["donación donaciones donativo", "🎗️"],
  ["impuesto multa comisión comisiones", "🧾"], ["niño niña hijo hija", "🧸"], ["préstamo deuda crédito", "💳"], ["ahorro", "📈"],
  ["lavandería limpieza tintorería", "🧺"], ["peluquería peluquero barbería", "💇"], ["cosmétic* maquillaje", "🧴"], ["manicura uñas", "💅"],
  ["mueble sofá", "🛋️"], ["tabaco cigarrillo", "🚬"],
];
