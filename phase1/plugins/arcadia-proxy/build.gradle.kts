plugins {java}
dependencies {
    implementation(project(":common"))
    compileOnly(files(providers.gradleProperty("velocityJar").get()))
}
tasks.jar {
    archiveBaseName.set("ArcadiaProxy")
    from(project(":common").extensions.getByType<SourceSetContainer>()["main"].output)
}
