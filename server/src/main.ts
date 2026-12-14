import { NestFactory } from "@nestjs/core"
import { ValidationPipe } from "@nestjs/common"
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger"
import helmet from "helmet"

import { AppModule } from "./app.module"

async function bootstrap() {
  const app = await NestFactory.create(AppModule)

  // Gzip JSON responses (large dashboards and lists shrink a lot over the wire).
  // Optional: skipped quietly if the "compression" package isn't installed yet.
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const compression = require("compression") as () => import("express").RequestHandler
    app.use(compression())
  } catch {
    // run `npm install` in the server folder to enable it
  }
  app.use(helmet())
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(",") ?? true,
    credentials: true,
  })
  app.setGlobalPrefix("api")
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    })
  )

  const swaggerConfig = new DocumentBuilder()
    .setTitle("NEXA by NCBA API")
    .setDescription(
      "HCM platform API — organizational structure, employees, and HR processes."
    )
    .setVersion("0.1.0")
    .addBearerAuth()
    .build()
  const document = SwaggerModule.createDocument(app, swaggerConfig)
  SwaggerModule.setup("api/docs", app, document)

  const port = process.env.PORT ? Number(process.env.PORT) : 4000
  await app.listen(port)
  // eslint-disable-next-line no-console
  console.log(`NEXA by NCBA API listening on port ${port}`)
}

bootstrap()
