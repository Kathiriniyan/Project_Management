import { Global, Module } from "@nestjs/common";
import { RecalcService } from "./recalc.service";

@Global()
@Module({
  providers: [RecalcService],
  exports: [RecalcService],
})
export class RecalcModule {}
